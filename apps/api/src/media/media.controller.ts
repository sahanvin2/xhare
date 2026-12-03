import * as crypto from "node:crypto";
import * as path from "node:path";
import { Readable } from "node:stream";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request, Response } from "express";
import { CurrentUser, Public } from "../common/decorators";
import { getOrBuildCachedWebp, optimizeImageBuffer } from "../common/image-optimizer";
import { STORAGE_PROVIDER, StorageProvider } from "../common/providers/storage.provider";

interface UploadedFormFile {
  buffer: Buffer;
  originalname?: string;
  mimetype?: string;
  size?: number;
}

@ApiTags("media")
@Controller("media")
export class MediaController {
  constructor(
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  private sanitizeKey(rawKey: string): string {
    if (!rawKey) throw new BadRequestException("Missing key query parameter.");
    if (rawKey.startsWith("http://") || rawKey.startsWith("https://")) {
      return rawKey;
    }
    const key = rawKey.replace(/^\/+/, "");
    if (!key || key.includes("..") || key.startsWith(".")) {
      throw new BadRequestException("Invalid storage key.");
    }
    return key;
  }

  @Public()
  @Get("signed")
  @ApiOperation({ summary: "Resolve Bunny CDN playback or asset URL for a media key." })
  async getSignedUrl(@Query("key") key: string) {
    const cleanKey = this.sanitizeKey(key);
    const local = await this.storage.readLocalBuffer(cleanKey);
    if (local) {
      return {
        key: cleanKey,
        url: `/api/v1/media/view?key=${encodeURIComponent(cleanKey)}`,
        expiresInSeconds: 3600,
      };
    }
    const url = await this.storage.presignGet(cleanKey, 3600);
    return { key: cleanKey, url, expiresInSeconds: 3600 };
  }

  @Public()
  @Get("view")
  @ApiOperation({ summary: "Stream local cached media (with optional WebP ?w= resizing) or redirect to Bunny Stream CDN." })
  async redirectToSigned(
    @Query("key") key: string,
    @Query("w") rawWidth: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const cleanKey = this.sanitizeKey(key);
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res.setHeader("Access-Control-Allow-Origin", "*");

    if (cleanKey.startsWith("http://") || cleanKey.startsWith("https://")) {
      return res.redirect(302, cleanKey);
    }

    // Stream video/audio/subtitle objects directly (zero RAM bloat for B2/disk and CORS-safe for subtitles)
    const lowerKey = cleanKey.toLowerCase();
    const isSubtitleFile = /\.(vtt|srt)$/.test(lowerKey);
    const isLikelyVideoOrAudio = /\.(mp4|webm|mov|m4v|mkv|mp3|m4a|wav|ogg)$/.test(lowerKey);
    if (isSubtitleFile) {
      const sub = await this.storage.readLocalBuffer(cleanKey);
      if (sub) {
        res.setHeader("Content-Type", lowerKey.endsWith(".srt") ? "text/plain; charset=utf-8" : "text/vtt; charset=utf-8");
        res.setHeader("Cache-Control", "public, max-age=3600");
        res.setHeader("Content-Length", String(sub.buffer.length));
        return res.status(200).end(sub.buffer);
      }
      const rangedSub = await this.storage.openRangeStream(cleanKey, undefined);
      if (rangedSub) {
        res.setHeader("Content-Type", lowerKey.endsWith(".srt") ? "text/plain; charset=utf-8" : "text/vtt; charset=utf-8");
        res.setHeader("Cache-Control", "public, max-age=3600");
        if (typeof rangedSub.contentLength === "number") {
          res.setHeader("Content-Length", String(rangedSub.contentLength));
        }
        res.status(200);
        rangedSub.stream.on("error", () => {
          if (!res.headersSent) res.status(502);
          res.end();
        });
        return rangedSub.stream.pipe(res);
      }
      throw new NotFoundException("Subtitle file not found.");
    }
    if (!rawWidth && (isLikelyVideoOrAudio || Boolean(req.headers.range))) {
      // When Cloudflare R2 custom CDN (e.g. https://cdn.xhare.cc) is enabled for direct edge delivery,
      // offload video/audio bytes directly to Cloudflare's zero-egress global CDN (supports Range & CORS).
      if (process.env.S3_REDIRECT_PUBLIC_MEDIA === "true") {
        const directCdn = this.storage.getPublicObjectUrl(cleanKey);
        if (directCdn) {
          res.setHeader("Cache-Control", "public, max-age=3600");
          return res.redirect(302, directCdn);
        }
      }
      const ranged = await this.storage.openRangeStream(cleanKey, req.headers.range);
      if (ranged) {
        res.setHeader("Content-Type", ranged.contentType);
        res.setHeader("Accept-Ranges", "bytes");
        res.setHeader("Cache-Control", "public, max-age=86400");
        if (ranged.contentRange) res.setHeader("Content-Range", ranged.contentRange);
        if (typeof ranged.contentLength === "number") {
          res.setHeader("Content-Length", String(ranged.contentLength));
        }
        res.status(ranged.status);
        ranged.stream.on("error", () => {
          if (!res.headersSent) res.status(502);
          res.end();
        });
        return ranged.stream.pipe(res);
      }
    }

    // Redirect unresized images/files directly to Cloudflare R2 edge CDN when enabled (zero VPS traffic)
    if (!rawWidth && !isSubtitleFile && process.env.S3_REDIRECT_PUBLIC_MEDIA === "true") {
      const directCdn = this.storage.getPublicObjectUrl(cleanKey);
      if (directCdn) {
        res.setHeader("Cache-Control", "public, max-age=86400");
        return res.redirect(302, directCdn);
      }
    }

    // Serve local cached assets (custom thumbnails, custom soundtracks, or optimized WebP images)
    const local = await this.storage.readLocalBuffer(cleanKey);
    if (local) {
      let { buffer, contentType } = local;
      const isImage = contentType.toLowerCase().startsWith("image/") && !contentType.toLowerCase().includes("svg");
      const reqW = rawWidth ? parseInt(rawWidth, 10) : 0;
      if (isImage && (reqW > 0 || contentType !== "image/webp")) {
        const opt = await getOrBuildCachedWebp(`local:${cleanKey}`, reqW > 0 ? reqW : 1280, async () => ({
          buffer,
          contentType,
        }));
        if (opt) {
          buffer = opt.buffer;
          contentType = opt.contentType;
        }
      }

      res.setHeader("Content-Type", contentType);
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Cache-Control", isImage ? "public, max-age=31536000, immutable" : "public, max-age=3600");

      const range = req.headers.range;
      if (range) {
        const match = range.match(/bytes=(\d*)-(\d*)/);
        if (match) {
          const start = match[1] ? parseInt(match[1], 10) : 0;
          const end = match[2] ? Math.min(parseInt(match[2], 10), buffer.length - 1) : buffer.length - 1;
          if (start >= 0 && start <= end && end < buffer.length) {
            const chunk = buffer.subarray(start, end + 1);
            res.status(206);
            res.setHeader("Content-Range", `bytes ${start}-${end}/${buffer.length}`);
            res.setHeader("Content-Length", String(chunk.length));
            return res.end(chunk);
          }
        }
      }

      res.setHeader("Content-Length", String(buffer.length));
      return res.status(200).end(buffer);
    }

    const url = await this.storage.presignGet(cleanKey, 3600);
    if (!url) throw new NotFoundException("Media asset not found.");
    return res.redirect(302, url);
  }

  @Public()
  @Get("bunny")
  @ApiOperation({ summary: "Stream Bunny CDN thumbnails & HLS manifests/segments with CORS headers for mobile & web." })
  async proxyBunnyAsset(
    @Query("path") rawPath: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const cleanPath = (rawPath || "").trim().replace(/^\/+/, "");
    if (
      !cleanPath ||
      cleanPath.includes("..") ||
      cleanPath.includes("\\") ||
      cleanPath.includes("://") ||
      !/^[A-Za-z0-9_.\-\/]+$/.test(cleanPath)
    ) {
      throw new BadRequestException("Invalid Bunny asset path.");
    }

    const cdnHost = this.storage.getCdnHostname();
    if (!cdnHost) throw new NotFoundException("Bunny CDN hostname not configured.");
    const upstreamUrl = `https://${cdnHost}/${cleanPath}`;

    const upstreamHeaders: Record<string, string> = {
      Referer: "https://xhare.cc/",
      Origin: "https://xhare.cc",
    };
    if (req.headers.range) {
      upstreamHeaders.Range = req.headers.range;
    }

    const upstream = await fetch(upstreamUrl, { headers: upstreamHeaders });
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res.setHeader("Access-Control-Allow-Origin", "*");

    if (!upstream.ok && upstream.status !== 206) {
      return res.status(upstream.status === 404 ? 404 : 502).end();
    }

    const contentType = upstream.headers.get("content-type") || "";
    const isPlaylist =
      cleanPath.toLowerCase().endsWith(".m3u8") ||
      contentType.toLowerCase().includes("mpegurl");

    if (isPlaylist) {
      const text = await upstream.text();
      const dir = path.posix.dirname(cleanPath);
      const prefixDir = dir === "." ? "" : `${dir}/`;
      const resolveSubPath = (entry: string): string => {
        const cleanEntry = entry.trim().split("?")[0] || "";
        if (cleanEntry.startsWith(`https://${cdnHost}/`)) {
          return cleanEntry.slice(`https://${cdnHost}/`.length).replace(/^\/+/, "");
        }
        if (cleanEntry.startsWith("/")) {
          return cleanEntry.replace(/^\/+/, "");
        }
        return path.posix.normalize(`${prefixDir}${cleanEntry}`);
      };

      const rewritten = text
        .split(/\r?\n/)
        .map((line) => {
          const trimmed = line.trim();
          if (!trimmed) return line;
          if (trimmed.startsWith("#")) {
            return line.replace(/URI="([^"]+)"/gi, (_m, uri: string) => {
              const target = resolveSubPath(uri);
              return `URI="/api/v1/media/bunny?path=${encodeURIComponent(target)}"`;
            });
          }
          const target = resolveSubPath(trimmed);
          return `/api/v1/media/bunny?path=${encodeURIComponent(target)}`;
        })
        .join("\n");

      res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
      res.setHeader("Cache-Control", "public, max-age=300");
      return res.status(200).send(rewritten);
    }

    if (contentType) res.setHeader("Content-Type", contentType);
    const len = upstream.headers.get("content-length");
    if (len) res.setHeader("Content-Length", len);
    const contentRange = upstream.headers.get("content-range");
    if (contentRange) res.setHeader("Content-Range", contentRange);
    const acceptRanges = upstream.headers.get("accept-ranges");
    if (acceptRanges) res.setHeader("Accept-Ranges", acceptRanges);
    res.setHeader("Cache-Control", upstream.headers.get("cache-control") || "public, max-age=86400");
    res.status(upstream.status);

    if (!upstream.body) return res.end();
    return Readable.fromWeb(upstream.body as unknown as NodeReadableStream).pipe(res);
  }

  @Public()
  @Get("image")
  @ApiOperation({ summary: "CORS-friendly WebP-optimizing image proxy with disk cache for Backblaze B2, Bunny CDN & Google profile images." })
  async proxyExternalImage(
    @Query("url") rawUrl: string,
    @Query("w") rawWidth: string | undefined,
    @Res() res: Response,
  ) {
    const clean = (rawUrl || "").trim();
    let parsed: URL;
    try {
      parsed = new URL(clean);
    } catch {
      throw new BadRequestException("Invalid image URL.");
    }
    if (parsed.protocol !== "https:") {
      throw new BadRequestException("Only HTTPS image URLs are allowed.");
    }
    const host = parsed.hostname.toLowerCase();
    const allowed =
      host === "f005.backblazeb2.com" ||
      host.endsWith(".backblazeb2.com") ||
      host === "lh3.googleusercontent.com" ||
      host.endsWith(".googleusercontent.com") ||
      host.endsWith(".b-cdn.net") ||
      host === "a.xhare.cc" ||
      host === "xhare.cc" ||
      host.endsWith(".xhare.cc");
    if (!allowed) {
      throw new BadRequestException("Image host not in allowlist.");
    }

    const targetW = rawWidth ? parseInt(rawWidth, 10) : 720;
    const cached = await getOrBuildCachedWebp(`ext:${parsed.toString()}`, targetW, async () => {
      const upstream = await fetch(parsed.toString(), {
        headers: {
          "User-Agent": "Mozilla/5.0",
          ...(host.endsWith(".b-cdn.net") ? { Referer: "https://xhare.cc/" } : {}),
        },
      });
      if (!upstream.ok) return null;
      const ct = upstream.headers.get("content-type") || "image/jpeg";
      if (!ct.toLowerCase().startsWith("image/") && !ct.toLowerCase().includes("octet-stream")) {
        return null;
      }
      const arrBuf = await upstream.arrayBuffer();
      if (!arrBuf.byteLength) return null;
      return {
        buffer: Buffer.from(arrBuf),
        contentType: ct.toLowerCase().startsWith("image/") ? ct : "image/jpeg",
      };
    });

    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res.setHeader("Access-Control-Allow-Origin", "*");
    if (!cached) {
      return res.status(404).end();
    }
    res.setHeader("Content-Type", cached.contentType);
    res.setHeader("Content-Length", String(cached.buffer.length));
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    return res.status(200).end(cached.buffer);
  }

  @Post("upload")
  @ApiBearerAuth()
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: 250 * 1024 * 1024 },
    }),
  )
  @ApiOperation({
    summary: "Upload post/community image (WebP + B2/cache) or inline video (Bunny Stream + cache).",
  })
  async uploadMediaFile(
    @CurrentUser("id") userId: string,
    @UploadedFile() file: UploadedFormFile | undefined,
    @Body() body: { dataUri?: string; filename?: string; contentType?: string } | undefined,
    @Query("filename") queryFilename: string | undefined,
    @Req() req: Request,
  ) {
    let buffer: Buffer | null = file?.buffer ? Buffer.from(file.buffer) : null;
    let rawName = file?.originalname || body?.filename || queryFilename || "media";
    let contentType = (file?.mimetype || body?.contentType || "").toLowerCase().trim();

    if ((!buffer || buffer.length === 0) && body?.dataUri) {
      const match = String(body.dataUri).match(/^data:([^;]+);base64,(.+)$/i);
      if (!match || !match[2]) {
        throw new BadRequestException("Invalid dataUri payload.");
      }
      contentType = match[1]!.toLowerCase();
      buffer = Buffer.from(match[2], "base64");
    }

    if ((!buffer || buffer.length === 0) && Buffer.isBuffer(req.body) && req.body.length > 0) {
      buffer = req.body;
      contentType = contentType || String(req.headers["content-type"] || "").split(";")[0]!.trim().toLowerCase();
    }

    if (!buffer || buffer.length === 0) {
      throw new BadRequestException("No media file received. Select an image or video and try again.");
    }

    const cleanUserId = (userId || "anon").replace(/[^a-zA-Z0-9_-]/g, "") || "anon";
    const extRaw = path.extname(rawName).toLowerCase();
    const baseRaw = path.basename(rawName, extRaw).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 40) || "asset";
    const suffix = `${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;

    const isVideo =
      contentType.startsWith("video/") ||
      [".mp4", ".mov", ".webm", ".m4v", ".mkv"].includes(extRaw);
    const isAudio =
      contentType.startsWith("audio/") ||
      [".mp3", ".m4a", ".wav", ".ogg", ".aac"].includes(extRaw);
    const isImage =
      !isVideo &&
      !isAudio &&
      (contentType.startsWith("image/") ||
        [".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif", ".heic", ".svg"].includes(extRaw));

    if (!isImage && !isVideo && !isAudio) {
      throw new BadRequestException("Unsupported file format. Please upload an image or video.");
    }

    const envOrigin = (process.env.API_PUBLIC_URL || "").trim().replace(/\/+$/, "");
    const reqProto = (req.headers["x-forwarded-proto"] as string | undefined)?.split(",")[0]?.trim() || req.protocol || "https";
    const reqHost = req.get("host");
    const apiOrigin = envOrigin || (reqHost ? `${reqProto}://${reqHost}` : "http://localhost:3001");

    if (isImage) {
      if (buffer.length > 20 * 1024 * 1024) {
        throw new BadRequestException("Image exceeds 20 MB limit.");
      }
      const inMime =
        contentType && contentType.startsWith("image/")
          ? contentType
          : extRaw === ".png"
            ? "image/png"
            : extRaw === ".webp"
              ? "image/webp"
              : extRaw === ".gif"
                ? "image/gif"
                : extRaw === ".svg"
                  ? "image/svg+xml"
                  : "image/jpeg";

      let outBuf = buffer;
      let outType = inMime;
      let outExt = extRaw || ".jpg";
      if (!inMime.includes("svg") && !inMime.includes("gif")) {
        const opt = await optimizeImageBuffer(buffer, inMime, { maxWidth: 1600, quality: 86 });
        outBuf = opt.buffer;
        outType = opt.contentType;
        outExt = opt.contentType === "image/webp" ? ".webp" : extRaw || ".jpg";
      }

      const key = `uploads/media/${cleanUserId}/${suffix}-${baseRaw}${outExt}`;
      await this.storage.uploadBuffer(key, outBuf, outType);
      const viewUrl = `${apiOrigin}/api/v1/media/view?key=${encodeURIComponent(key)}`;
      const s3Url = this.storage.getPublicObjectUrl(key);

      return {
        ok: true,
        type: "image",
        key,
        url: viewUrl,
        cdnUrl: s3Url || viewUrl,
        contentType: outType,
        sizeBytes: outBuf.length,
      };
    }

    if (isVideo) {
      if (buffer.length > 250 * 1024 * 1024) {
        throw new BadRequestException("Inline post video exceeds 250 MB limit.");
      }
      const outExt = extRaw || ".mp4";
      const inMime = contentType && contentType.startsWith("video/") ? contentType : "video/mp4";
      const key = `uploads/post-videos/${cleanUserId}/${suffix}-${baseRaw}${outExt}`;
      await this.storage.uploadBuffer(key, buffer, inMime);
      const viewUrl = `${apiOrigin}/api/v1/media/view?key=${encodeURIComponent(key)}`;

      let bunnyGuid: string | null = null;
      let hlsUrl: string | null = null;
      let thumbUrl: string | null = null;
      try {
        const created = await this.storage.createBunnyVideo(baseRaw.replace(/[_-]+/g, " ") || "Xhare Post Video");
        const uploaded = await this.storage.uploadBunnyVideo(created.guid, buffer);
        if (uploaded.success) {
          bunnyGuid = created.guid;
          hlsUrl = created.hlsUrl;
          thumbUrl = created.thumbUrl;
        }
      } catch {}

      return {
        ok: true,
        type: "video",
        key,
        url: viewUrl,
        hlsUrl,
        thumbUrl,
        bunnyGuid,
        contentType: inMime,
        sizeBytes: buffer.length,
      };
    }

    // Audio fallback
    const audioExt = extRaw || ".mp3";
    const audioMime = contentType && contentType.startsWith("audio/") ? contentType : "audio/mpeg";
    const key = `uploads/audio/${cleanUserId}/${suffix}-${baseRaw}${audioExt}`;
    await this.storage.uploadBuffer(key, buffer, audioMime);
    const viewUrl = `${apiOrigin}/api/v1/media/view?key=${encodeURIComponent(key)}`;
    return {
      ok: true,
      type: "audio",
      key,
      url: viewUrl,
      contentType: audioMime,
      sizeBytes: buffer.length,
    };
  }

  @Public()
  @Post("health-check")
  @ApiOperation({ summary: "Verify Bunny Stream & Bunny CDN connectivity." })
  async healthCheck() {
    const videos = await this.storage.listBunnyVideos(1, 10);
    return {
      ok: true,
      provider: "bunny-stream",
      libraryId: this.storage.getLibraryId(),
      cdnHostname: this.storage.getCdnHostname(),
      videoCount: videos.length,
    };
  }
}
