import { createWriteStream } from "node:fs";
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
 * processors. Implementations persist media under the S3-compatible MinIO
 * bucket configured via `MINIO_*` environment variables.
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
 * S3/MinIO-backed storage provider. `forcePathStyle: true` is required by
 * MinIO; the same client works against AWS S3 by pointing the endpoint at the
 * regional service URL and disabling path style.
 */
export class S3StorageProvider implements StorageProvider {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor() {
    const endpoint =
      env.s3Endpoint ||
      `${env.minioUseSsl ? "https" : "http"}://${env.minioEndpoint}:${env.minioPort}`;
    this.client = new S3Client({
      endpoint,
      region: env.s3Region || "us-east-005",
      forcePathStyle: true,
      credentials: {
        accessKeyId: env.s3AccessKeyId,
        secretAccessKey: env.s3SecretAccessKey,
      },
    });
    this.bucket = env.s3Bucket;
  }

  async downloadFile(key: string, localPath: string): Promise<void> {
    await fs.mkdir(path.dirname(localPath), { recursive: true });
    const response = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
    );
    const body = response.Body as unknown as NodeJS.ReadableStream | undefined;
    if (!body) throw new Error(`Object ${key} has no body`);
    await pipeline(body, createWriteStream(localPath));
  }

  async uploadFile(key: string, localPath: string, contentType: string): Promise<void> {
    const body = await fs.readFile(localPath);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  async uploadDirectory(localDir: string, keyPrefix: string): Promise<string[]> {
    const files = await walk(localDir);
    const keys: string[] = [];
    for (const file of files) {
      const relative = path.relative(localDir, file).split(path.sep).join("/");
      const key = `${keyPrefix.replace(/\/+$/, "")}/${relative}`;
      await this.uploadFile(key, file, contentTypeFor(relative));
      keys.push(key);
    }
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
    case ".ts":
      return "video/mp2t";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".png":
      return "image/png";
    default:
      return "application/octet-stream";
  }
}

let shared: StorageProvider | undefined;

/** Return the process-wide storage provider instance. */
export function getStorage(): StorageProvider {
  if (!shared) shared = new S3StorageProvider();
  return shared;
}