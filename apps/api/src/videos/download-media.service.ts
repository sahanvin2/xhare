import { spawn } from "node:child_process";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ConfigService } from "@nestjs/config";
import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import type { Response } from "express";

export interface DownloadSource { url: string; hls: boolean }

@Injectable()
export class DownloadMediaService {
  private ffmpegCheck?: Promise<boolean>;
  constructor(private readonly config: ConfigService) {}

  private ffmpegPath() { return this.config.get<string>("FFMPEG_PATH") || "ffmpeg"; }

  private requestHeaders(): Record<string, string> {
    return { "User-Agent": "Mozilla/5.0", Referer: this.config.get<string>("NEXT_PUBLIC_SITE_URL") || "http://localhost:3000/" };
  }

  private hasFfmpeg(): Promise<boolean> {
    return this.ffmpegCheck ??= new Promise<boolean>((resolve) => {
      const child = spawn(this.ffmpegPath(), ["-version"], { windowsHide: true, stdio: "ignore" });
      const timer = setTimeout(() => { child.kill(); resolve(false); }, 5000);
      child.once("error", () => { clearTimeout(timer); resolve(false); });
      child.once("exit", (code) => { clearTimeout(timer); resolve(code === 0); });
    });
  }

  private async exists(url: string): Promise<boolean> {
    try {
      const result = await fetch(url, { method: "HEAD", headers: this.requestHeaders(), redirect: "error", signal: AbortSignal.timeout(10_000) });
      return result.ok;
    } catch { return false; }
  }

  /** Check exact resolution before charging; never substitute the source or higher quality. */
  async prepare(mp4Url: string, hlsUrl?: string): Promise<DownloadSource> {
    if (await this.exists(mp4Url)) return { url: mp4Url, hls: false };
    if (hlsUrl && await this.hasFfmpeg() && await this.exists(hlsUrl)) return { url: hlsUrl, hls: true };
    throw new ServiceUnavailableException("This download is not ready. Please try again later. No coins were charged.");
  }

  async send(source: DownloadSource, filename: string, res: Response, range?: string): Promise<void> {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Content-Type", "video/mp4");

    if (!source.hls) {
      const abort = new AbortController();
      const onClose = () => abort.abort();
      res.once("close", onClose);
      try {
        const upstream = await fetch(source.url, {
          headers: { ...this.requestHeaders(), ...(range ? { Range: range } : {}) }, redirect: "error", signal: abort.signal,
        });
        if ((!upstream.ok && upstream.status !== 206) || !upstream.body) {
          await upstream.body?.cancel();
          throw new ServiceUnavailableException("Video download is temporarily unavailable. Retry using your existing unlock.");
        }
        res.status(upstream.status);
        for (const name of ["content-length", "content-range", "accept-ranges"]) {
          const value = upstream.headers.get(name);
          if (value) res.setHeader(name, value);
        }
        await pipeline(Readable.fromWeb(upstream.body as any), res);
      } catch (error) {
        if (res.headersSent || res.destroyed) { if (!res.destroyed) res.destroy(); }
        else throw error;
      } finally { res.off("close", onClose); }
      return;
    }

    // Remux a trusted, server-selected rendition into a real MP4. Never concatenate TS as MP4.
    res.setHeader("Accept-Ranges", "none");
    const child = spawn(this.ffmpegPath(), [
      "-nostdin", "-v", "error", "-rw_timeout", "15000000",
      "-user_agent", this.requestHeaders()["User-Agent"], "-referer", this.requestHeaders().Referer,
      "-protocol_whitelist", "http,https,tcp,tls,crypto", "-i", source.url,
      "-map", "0:v:0", "-map", "0:a:0?", "-c", "copy",
      "-bsf:a", "aac_adtstoasc",
      "-movflags", "frag_keyframe+empty_moov", "-f", "mp4", "pipe:1",
    ], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    child.stderr.resume();
    const stop = () => { child.kill(); };
    res.once("close", stop);
    const completed = new Promise<void>((resolve, reject) => {
      child.once("error", reject);
      child.once("exit", (code) => code === 0 ? resolve() : reject(new Error("Video conversion failed. Retry your existing unlock.")));
    });
    void completed.catch(() => {});
    try {
      await pipeline(child.stdout, res, { end: false });
      await completed;
      res.end();
    } catch (error) {
      if (!res.destroyed) res.destroy(error instanceof Error ? error : undefined);
    }
    finally { res.off("close", stop); stop(); }
  }
}
