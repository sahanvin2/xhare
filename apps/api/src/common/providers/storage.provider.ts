import * as crypto from "node:crypto";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { optimizeImageBuffer } from "../image-optimizer";

/** DI token for the object-storage & Bunny Stream abstraction. */
export const STORAGE_PROVIDER = "STORAGE_PROVIDER";

/** A pre-signed or direct upload target issued for a single object key. */
export interface PresignedUpload {
  uploadUrl: string;
  key: string;
  method: "PUT";
  expiresAt: string;
  headers: Record<string, string>;
}

/** Video metadata returned by the Bunny Stream REST API (`video.bunnycdn.com`). */
export interface BunnyStreamVideoInfo {
  videoLibraryId: number;
  guid: string;
  title: string;
  description?: string | null;
  dateUploaded?: string;
  views?: number;
  isPublic?: boolean;
  length: number;
  status: number;
  framerate?: number;
  width: number;
  height: number;
  availableResolutions: string | null;
  encodeProgress: number;
  storageSize: number;
  thumbnailFileName?: string;
  thumbnailUrl?: string;
  hasMP4Fallback?: boolean;
}

export interface BunnyQualityAsset {
  type: string;
  key: string;
  url: string;
  width?: number;
  height?: number;
}

/**
 * Unified Bunny Stream + Bunny CDN storage abstraction for Xhare (`vz-06af7a96-1ff.b-cdn.net`).
 */
export interface StorageProvider {
  presignPut(
    key: string,
    contentType: string,
    sizeBytes?: number,
  ): Promise<PresignedUpload>;
  presignGet(key: string, expiresInSeconds?: number): Promise<string>;
  publicUrl(key: string): string;
  createFolderMarker(
    folderPrefix: string,
    metadata?: Record<string, unknown>,
  ): Promise<void>;
  uploadBuffer(
    key: string,
    body: Buffer | Uint8Array,
    contentType: string,
  ): Promise<void>;
  ensureUserFolder(
    userId: string,
    metadata?: Record<string, unknown>,
  ): Promise<void>;
  listObjects(prefix?: string): Promise<Array<{ key: string; size: number; lastModified?: Date }>>;
  readLocalBuffer(key: string): Promise<{ buffer: Buffer; contentType: string } | null>;
  getCdnHostname(): string;
  getLibraryId(): string;
  createBunnyVideo(title: string): Promise<{
    guid: string;
    libraryId: string;
    hlsUrl: string;
    thumbUrl: string;
    previewUrl: string;
  }>;
  createTusUploadSignature(guid: string): {
    endpoint: string;
    libraryId: string;
    videoId: string;
    expire: number;
    signature: string;
  };
  uploadBunnyVideo(
    guid: string,
    body: Buffer | Uint8Array,
  ): Promise<{ success: boolean; statusCode: number; message?: string }>;
  getBunnyVideo(guid: string): Promise<BunnyStreamVideoInfo | null>;
  updateBunnyVideoTitle(guid: string, title: string): Promise<boolean>;
  listBunnyVideos(page?: number, itemsPerPage?: number): Promise<BunnyStreamVideoInfo[]>;
  deleteBunnyVideo(guid: string): Promise<boolean>;
  buildQualityAssets(guid: string, availableResolutions?: string | null): BunnyQualityAsset[];
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID_PREFIX_REGEX = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(\/.*)?$/i;

function guessContentType(key: string): string {
  const lower = key.toLowerCase();
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".webm")) return "video/webm";
  if (lower.endsWith(".mov")) return "video/quicktime";
  if (lower.endsWith(".m3u8")) return "application/vnd.apple.mpegurl";
  if (lower.endsWith(".ts")) return "video/mp2t";
  if (lower.endsWith(".mp3")) return "audio/mpeg";
  if (lower.endsWith(".wav")) return "audio/wav";
  if (lower.endsWith(".ogg")) return "audio/ogg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  return "application/octet-stream";
}

/**
 * Bunny Stream & Bunny CDN Storage Provider (`video.bunnycdn.com` / `vz-06af7a96-1ff.b-cdn.net`).
 * Replaces Backblaze B2 completely.
 */
@Injectable()
export class S3StorageProvider implements StorageProvider, OnModuleInit {
  private readonly logger = new Logger(S3StorageProvider.name);
  private readonly libraryId: string;
  private readonly apiKey: string;
  private readonly readOnlyApiKey: string;
  private readonly cdnHostname: string;
  private readonly cacheDir: string;

  constructor(private readonly config: ConfigService) {
    this.libraryId =
      this.config.get<string>("BUNNY_STREAM_LIBRARY_ID") || "817612";
    this.apiKey =
      this.config.get<string>("BUNNY_STREAM_API_KEY") || "";
    this.readOnlyApiKey =
      this.config.get<string>("BUNNY_STREAM_READONLY_API_KEY") || "";
    this.cdnHostname =
      this.config.get<string>("BUNNY_STREAM_CDN_HOSTNAME") ||
      "vz-06af7a96-1ff.b-cdn.net";

    this.cacheDir = path.resolve(process.cwd(), "storage", "bunny-cache");

    if (!this.apiKey) {
      this.logger.warn(
        "BUNNY_STREAM_API_KEY is not set; Bunny Stream uploads and mutations will be disabled until configured in .env.",
      );
    }
    this.logger.log(
      `Bunny Stream Provider initialized (Library ID: ${this.libraryId}, CDN: https://${this.cdnHostname})`,
    );
  }

  async onModuleInit(): Promise<void> {
    try {
      await fs.mkdir(this.cacheDir, { recursive: true });
    } catch (err) {
      this.logger.warn(`Could not initialize local Bunny cache dir: ${err}`);
    }
  }

  getCdnHostname(): string {
    return this.cdnHostname;
  }

  getLibraryId(): string {
    return this.libraryId;
  }

  async createBunnyVideo(title: string): Promise<{
    guid: string;
    libraryId: string;
    hlsUrl: string;
    thumbUrl: string;
    previewUrl: string;
  }> {
    const cleanTitle = (title || "Xhare Video").trim().slice(0, 200);
    const res = await fetch(
      `https://video.bunnycdn.com/library/${encodeURIComponent(this.libraryId)}/videos`,
      {
        method: "POST",
        headers: {
          AccessKey: this.apiKey,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ title: cleanTitle }),
      },
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Bunny Stream createVideo failed (HTTP ${res.status}): ${errText}`);
    }

    const data = (await res.json()) as { guid: string };
    const guid = data.guid;
    return {
      guid,
      libraryId: this.libraryId,
      hlsUrl: `https://${this.cdnHostname}/${guid}/playlist.m3u8`,
      thumbUrl: `https://${this.cdnHostname}/${guid}/thumbnail.jpg`,
      previewUrl: `https://${this.cdnHostname}/${guid}/preview.webp`,
    };
  }

  createTusUploadSignature(guid: string): {
    endpoint: string;
    libraryId: string;
    videoId: string;
    expire: number;
    signature: string;
  } {
    const expire = Math.floor(Date.now() / 1000) + 3600 * 6; // 6 hours
    const signature = crypto
      .createHash("sha256")
      .update(`${this.libraryId}${this.apiKey}${expire}${guid}`)
      .digest("hex");
    return {
      endpoint: "https://video.bunnycdn.com/tusupload",
      libraryId: this.libraryId,
      videoId: guid,
      expire,
      signature,
    };
  }

  async uploadBunnyVideo(
    guid: string,
    body: Buffer | Uint8Array,
  ): Promise<{ success: boolean; statusCode: number; message?: string }> {
    const res = await fetch(
      `https://video.bunnycdn.com/library/${encodeURIComponent(this.libraryId)}/videos/${encodeURIComponent(guid)}`,
      {
        method: "PUT",
        headers: {
          AccessKey: this.apiKey,
          Accept: "application/json",
          "Content-Type": "application/octet-stream",
        },
        body: body as unknown as BodyInit,
      },
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      this.logger.error(`Bunny Stream uploadBinary failed for ${guid}: HTTP ${res.status} ${errText}`);
      return { success: false, statusCode: res.status, message: errText };
    }

    const json = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      statusCode?: number;
      message?: string;
    };
    return {
      success: json.success ?? true,
      statusCode: json.statusCode ?? 200,
      message: json.message,
    };
  }

  async getBunnyVideo(guid: string): Promise<BunnyStreamVideoInfo | null> {
    if (!guid || !UUID_REGEX.test(guid.trim())) return null;
    try {
      const res = await fetch(
        `https://video.bunnycdn.com/library/${encodeURIComponent(this.libraryId)}/videos/${encodeURIComponent(guid.trim())}`,
        {
          headers: {
            AccessKey: this.apiKey || this.readOnlyApiKey,
            Accept: "application/json",
          },
        },
      );
      if (!res.ok) return null;
      return (await res.json()) as BunnyStreamVideoInfo;
    } catch (err) {
      this.logger.warn(`Failed to fetch Bunny video ${guid}: ${err}`);
      return null;
    }
  }

  async updateBunnyVideoTitle(guid: string, title: string): Promise<boolean> {
    if (!guid || !UUID_REGEX.test(guid.trim())) return false;
    const cleanTitle = (title || "Xhare Video").trim().slice(0, 200);
    try {
      const res = await fetch(
        `https://video.bunnycdn.com/library/${encodeURIComponent(this.libraryId)}/videos/${encodeURIComponent(guid.trim())}`,
        {
          method: "POST",
          headers: {
            AccessKey: this.apiKey,
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ title: cleanTitle }),
        },
      );
      return res.ok;
    } catch {
      return false;
    }
  }

  async listBunnyVideos(page = 1, itemsPerPage = 100): Promise<BunnyStreamVideoInfo[]> {
    try {
      const res = await fetch(
        `https://video.bunnycdn.com/library/${encodeURIComponent(this.libraryId)}/videos?page=${page}&itemsPerPage=${itemsPerPage}`,
        {
          headers: {
            AccessKey: this.apiKey || this.readOnlyApiKey,
            Accept: "application/json",
          },
        },
      );
      if (!res.ok) {
        this.logger.warn(`Bunny listVideos returned HTTP ${res.status}`);
        return [];
      }
      const data = (await res.json()) as { items?: BunnyStreamVideoInfo[] };
      return Array.isArray(data?.items) ? data.items : [];
    } catch (err) {
      this.logger.warn(`Failed to list Bunny Stream videos: ${err}`);
      return [];
    }
  }

  async deleteBunnyVideo(guid: string): Promise<boolean> {
    if (!guid || !UUID_REGEX.test(guid.trim())) return false;
    try {
      const res = await fetch(
        `https://video.bunnycdn.com/library/${encodeURIComponent(this.libraryId)}/videos/${encodeURIComponent(guid.trim())}`,
        {
          method: "DELETE",
          headers: {
            AccessKey: this.apiKey,
            Accept: "application/json",
          },
        },
      );
      return res.ok;
    } catch {
      return false;
    }
  }

  buildQualityAssets(guid: string, availableResolutions?: string | null): BunnyQualityAsset[] {
    const cleanGuid = guid.trim();
    const assets: BunnyQualityAsset[] = [
      {
        type: "hls",
        key: cleanGuid,
        url: `https://${this.cdnHostname}/${cleanGuid}/playlist.m3u8`,
      },
      {
        type: "preview",
        key: `${cleanGuid}/preview.webp`,
        url: `https://${this.cdnHostname}/${cleanGuid}/preview.webp`,
      },
    ];

    const rawRes = (availableResolutions || "")
      .split(",")
      .map((r) => r.trim().toLowerCase())
      .filter((r) => /^\d+p$/.test(r));

    const uniqueSorted = Array.from(new Set(rawRes)).sort(
      (a, b) => parseInt(b, 10) - parseInt(a, 10),
    );

    for (const resLabel of uniqueSorted) {
      const h = parseInt(resLabel, 10);
      assets.push({
        type: `hls_${resLabel}`,
        key: `${cleanGuid}/${resLabel}/video.m3u8`,
        url: `https://${this.cdnHostname}/${cleanGuid}/${resLabel}/video.m3u8`,
        height: Number.isFinite(h) ? h : undefined,
      });
    }

    return assets;
  }

  private resolveCacheFilePath(key: string): string {
    const clean = key
      .replace(/^\/+/, "")
      .replace(/\.\./g, "_")
      .replace(/[:*?"<>|]/g, "_");
    return path.resolve(this.cacheDir, clean);
  }

  async presignPut(
    key: string,
    contentType: string,
  ): Promise<PresignedUpload> {
    const cleanKey = key.replace(/^\/+/, "");
    return {
      uploadUrl: `https://video.bunnycdn.com/library/${this.libraryId}/videos/${cleanKey}`,
      key: cleanKey,
      method: "PUT",
      expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      headers: {
        "Content-Type": contentType || "application/octet-stream",
      },
    };
  }

  async presignGet(key: string): Promise<string> {
    return this.publicUrl(key);
  }

  publicUrl(key: string): string {
    if (!key) return "";
    if (key.startsWith("http://") || key.startsWith("https://")) {
      return key;
    }
    const cleanKey = key.replace(/^\/+/, "");
    if (UUID_REGEX.test(cleanKey)) {
      return `https://${this.cdnHostname}/${cleanKey}/playlist.m3u8`;
    }
    const uuidMatch = cleanKey.match(UUID_PREFIX_REGEX);
    if (uuidMatch) {
      const guid = uuidMatch[1];
      const suffix = uuidMatch[2] || "/playlist.m3u8";
      return `https://${this.cdnHostname}/${guid}${suffix}`;
    }
    return `https://${this.cdnHostname}/${cleanKey}`;
  }

  async createFolderMarker(
    folderPrefix: string,
    metadata: Record<string, unknown> = {},
  ): Promise<void> {
    try {
      const normalized = folderPrefix.replace(/^\/+/, "").replace(/\/+$/, "");
      const filePath = this.resolveCacheFilePath(`${normalized}/.keep`);
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      await fs.writeFile(
        filePath,
        JSON.stringify({ folder: normalized, createdAt: new Date().toISOString(), ...metadata }, null, 2),
        "utf8",
      );
    } catch {}
  }

  async uploadBuffer(
    key: string,
    body: Buffer | Uint8Array,
    contentType: string,
  ): Promise<void> {
    let finalBody: Buffer | Uint8Array = body;
    let finalType = contentType;
    if ((contentType || "").toLowerCase().startsWith("image/") && !contentType.toLowerCase().includes("svg")) {
      const isAvatarOrCover = key.includes("avatar") || key.includes("music/covers");
      const opt = await optimizeImageBuffer(body, contentType, {
        maxWidth: isAvatarOrCover ? 640 : 1280,
        quality: 84,
      });
      finalBody = opt.buffer;
      finalType = opt.contentType;
    }
    const filePath = this.resolveCacheFilePath(key);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, finalBody);
    await fs
      .writeFile(`${filePath}.meta.json`, JSON.stringify({ contentType: finalType, size: finalBody.length }), "utf8")
      .catch(() => {});
  }

  async readLocalBuffer(key: string): Promise<{ buffer: Buffer; contentType: string } | null> {
    try {
      const filePath = this.resolveCacheFilePath(key);
      const buffer = await fs.readFile(filePath);
      let contentType = guessContentType(key);
      try {
        const metaRaw = await fs.readFile(`${filePath}.meta.json`, "utf8");
        const parsed = JSON.parse(metaRaw) as { contentType?: string };
        if (parsed?.contentType) contentType = parsed.contentType;
      } catch {}
      return { buffer, contentType };
    } catch {
      return null;
    }
  }

  async ensureUserFolder(
    userId: string,
    metadata: Record<string, unknown> = {},
  ): Promise<void> {
    const cleanUserId = userId.replace(/[^a-zA-Z0-9_-]/g, "");
    await this.createFolderMarker(`users/${cleanUserId}`, {
      userId: cleanUserId,
      type: "user_root",
      ...metadata,
    });
  }

  async listObjects(): Promise<Array<{ key: string; size: number; lastModified?: Date }>> {
    const videos = await this.listBunnyVideos(1, 100);
    return videos.map((v) => ({
      key: v.guid,
      size: Number(v.storageSize ?? 0),
      lastModified: v.dateUploaded ? new Date(v.dateUploaded) : new Date(),
    }));
  }
}

export class MockStorageProvider extends S3StorageProvider {}
