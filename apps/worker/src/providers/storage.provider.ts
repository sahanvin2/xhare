import { createReadStream, createWriteStream } from "node:fs";
import { promises as fs } from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "../env";

/**
 * Object-storage abstraction used by the transcoding, fingerprint, and cleanup
 * processors. Implementations persist media under Cloudflare R2 / S3-compatible
 * storage configured via `S3_*` environment variables.
 */
export interface StorageProvider {
  downloadFile(key: string, localPath: string): Promise<void>;
  uploadFile(key: string, localPath: string, contentType: string): Promise<void>;
  uploadDirectory(localDir: string, keyPrefix: string): Promise<string[]>;
  deletePrefix(prefix: string): Promise<string[]>;
  presignGetUrl(key: string, expiresInSeconds?: number): Promise<string>;
  publicUrl(key: string): string;
}

/**
 * Cloudflare R2 / S3-compatible storage provider.
 */
export class S3StorageProvider implements StorageProvider {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor() {
    this.bucket = env.s3Bucket;
    const rawEndpoint = (
      env.s3Endpoint ||
      `${env.minioUseSsl ? "https" : "http"}://${env.minioEndpoint}:${env.minioPort}`
    )
      .trim()
      .replace(/\/+$/, "");
    // Strip trailing "/<bucket>" if configured with R2's bucket-scoped endpoint URL
    const endpoint =
      this.bucket && rawEndpoint.endsWith(`/${this.bucket}`)
        ? rawEndpoint.slice(0, -(this.bucket.length + 1))
        : rawEndpoint;
    this.client = new S3Client({
      endpoint,
      region: env.s3Region || "auto",
      forcePathStyle: true,
      credentials: {
        accessKeyId: env.s3AccessKeyId,
        secretAccessKey: env.s3SecretAccessKey,
      },
    });
  }

  private normalizeKey(key: string): string {
    const trimmed = key.trim();
    const pubBase = env.s3PublicUrl.trim().replace(/\/+$/, "");
    if (pubBase && trimmed.startsWith(`${pubBase}/`)) {
      return trimmed.slice(pubBase.length + 1).replace(/^\/+/, "");
    }
    return trimmed.replace(/^\/+/, "");
  }

  async downloadFile(key: string, localPath: string): Promise<void> {
    const cleanKey = this.normalizeKey(key);
    await fs.mkdir(path.dirname(localPath), { recursive: true });
    const response = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: cleanKey }),
    );
    const body = response.Body as unknown as NodeJS.ReadableStream | undefined;
    if (!body) throw new Error(`Object ${cleanKey} has no body`);
    await pipeline(body, createWriteStream(localPath));
  }

  async uploadFile(key: string, localPath: string, contentType: string): Promise<void> {
    const cleanKey = this.normalizeKey(key);
    const stat = await fs.stat(localPath);
    const cacheControl = cacheControlFor(localPath);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: cleanKey,
        Body: createReadStream(localPath),
        ContentLength: stat.size,
        ContentType: contentType,
        CacheControl: cacheControl,
      }),
    );
  }

  async uploadDirectory(localDir: string, keyPrefix: string): Promise<string[]> {
    const files = await walk(localDir);
    const cleanPrefix = keyPrefix.replace(/^\/+|\/+$/g, "");
    const keys: string[] = [];
    const concurrency = 6;
    let cursor = 0;

    const worker = async (): Promise<void> => {
      while (cursor < files.length) {
        const idx = cursor;
        cursor += 1;
        const file = files[idx];
        const relative = path.relative(localDir, file).split(path.sep).join("/");
        const key = `${cleanPrefix}/${relative}`;
        await this.uploadFile(key, file, contentTypeFor(relative));
        keys.push(key);
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(concurrency, Math.max(1, files.length)) }, () => worker()),
    );
    return keys;
  }

  async deletePrefix(prefix: string): Promise<string[]> {
    const deleted: string[] = [];
    let token: string | undefined;
    do {
      const response = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          ContinuationToken: token,
        }),
      );
      for (const object of response.Contents ?? []) {
        if (!object.Key) continue;
        await this.client.send(
          new DeleteObjectCommand({ Bucket: this.bucket, Key: object.Key }),
        );
        deleted.push(object.Key);
      }
      token = response.IsTruncated ? response.NextContinuationToken : undefined;
    } while (token);
    return deleted;
  }

  async presignGetUrl(key: string, expiresInSeconds = 3600): Promise<string> {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      { expiresIn: expiresInSeconds },
    );
  }

  publicUrl(key: string): string {
    const cleanKey = key.replace(/^\/+/, "");
    const base = env.s3PublicUrl || `${env.minioPublicUrl.replace(/\/+$/, "")}/${this.bucket}`;
    return `${base.replace(/\/+$/, "")}/${cleanKey}`;
  }
}

async function walk(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walk(full)));
    } else {
      files.push(full);
    }
  }
  return files;
}

function contentTypeFor(fileName: string): string {
  const extension = path.extname(fileName).toLowerCase();
  switch (extension) {
    case ".m3u8":
      return "application/vnd.apple.mpegurl";
    case ".m4s":
      return "video/iso.segment";
    case ".ts":
      return "video/mp2t";
    case ".mp4":
      return "video/mp4";
    case ".m4a":
      return "audio/mp4";
    case ".mp3":
      return "audio/mpeg";
    case ".vtt":
      return "text/vtt; charset=utf-8";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".png":
      return "image/png";
    case ".webp":
      return "image/webp";
    default:
      return "application/octet-stream";
  }
}

function cacheControlFor(fileName: string): string {
  const extension = path.extname(fileName).toLowerCase();
  if (extension === ".m3u8") {
    return "public, max-age=300";
  }
  if (extension === ".vtt") {
    return "public, max-age=3600";
  }
  return "public, max-age=31536000, immutable";
}

let shared: StorageProvider | undefined;

/** Return the process-wide storage provider instance. */
export function getStorage(): StorageProvider {
  if (!shared) shared = new S3StorageProvider();
  return shared;
}