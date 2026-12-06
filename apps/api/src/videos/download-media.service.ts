import { spawn } from "node:child_process";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ConfigService } from "@nestjs/config";
import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import type { Response } from "express";

export interface DownloadAudioTrack {
  lang: string;
  label: string;
  uri: string;
  isDefault: boolean;
}

export interface DownloadSource {
  url: string;
  hls: boolean;
  audioLang?: string;
  fallbackAudioUrl?: string;
}

function parseHlsAttr(line: string, key: string): string | undefined {
  const quoted = new RegExp(`${key}="([^"]*)"`).exec(line);
  if (quoted) return quoted[1];
  const bare = new RegExp(`${key}=([^,\\s]+)`).exec(line);
  return bare ? bare[1] : undefined;
}

export function parseMasterAudioTracks(masterText: string, baseUrl: string): DownloadAudioTrack[] {
  const tracks: DownloadAudioTrack[] = [];
  const seen = new Set<string>();
  for (const rawLine of masterText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith("#EXT-X-MEDIA:") || parseHlsAttr(line, "TYPE") !== "AUDIO") continue;
    const rawUri = parseHlsAttr(line, "URI");
    if (!rawUri) continue;
    let uri: string;
    try {
      uri = new URL(rawUri, baseUrl).toString();
    } catch {
      continue;
    }
    const lang = (parseHlsAttr(line, "LANGUAGE") || (tracks.length === 0 ? "en" : `t${tracks.length}`)).toLowerCase();
    const name = parseHlsAttr(line, "NAME") || (lang === "si" ? "සිංහල (AI)" : "Original (EN)");
    const isDefault = (parseHlsAttr(line, "DEFAULT") || "").toUpperCase() === "YES";
    if (seen.has(lang)) continue;
    seen.add(lang);
    tracks.push({ lang, label: name, uri, isDefault });
  }
  return tracks;
}

function parseFirstVariantUrl(masterText: string, baseUrl: string): string | null {
  const lines = masterText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (let i = 0; i < lines.length - 1; i += 1) {
    if (lines[i].startsWith("#EXT-X-STREAM-INF:")) {
      try {
        return new URL(lines[i + 1], baseUrl).toString();
      } catch {
        return null;
      }
    }
  }
  return null;
}

function isFmp4Playlist(playlistText: string): boolean {
  return playlistText.includes("#EXT-X-MAP:") || /\.m4s(?:$|\?|\r|\n)/i.test(playlistText);
}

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

  async fetchPlaylistText(url: string): Promise<string | null> {
    try {
      const result = await fetch(url, { headers: this.requestHeaders(), redirect: "error", signal: AbortSignal.timeout(10_000) });
      if (!result.ok) return null;
      const text = await result.text();
      return text.includes("#EXTM3U") ? text : null;
    } catch {
      return null;
    }
  }

  /** Inspect an HLS master/wrapper playlist and return available named audio tracks. */
  async listAudioTracks(hlsUrl?: string): Promise<DownloadAudioTrack[]> {
    if (!hlsUrl) return [];
    const text = await this.fetchPlaylistText(hlsUrl);
    if (!text) return [];
    return parseMasterAudioTracks(text, hlsUrl);
  }

  /** Check exact resolution before charging; never substitute the source or higher quality. */
  async prepare(
    mp4Url: string,
    hlsUrl?: string,
    opts?: { audioLang?: string; fallbackAudioUrl?: string },
  ): Promise<DownloadSource> {
    // Only use raw/static MP4 if no alternate dubbed audio language was explicitly requested.
    if (!opts?.audioLang && await this.exists(mp4Url)) {
      return { url: mp4Url, hls: false };
    }
    if (hlsUrl && await this.hasFfmpeg() && await this.exists(hlsUrl)) {
      return {
        url: hlsUrl,
        hls: true,
        audioLang: opts?.audioLang,
        fallbackAudioUrl: opts?.fallbackAudioUrl,
      };
    }
    if (await this.exists(mp4Url)) {
      return { url: mp4Url, hls: false };
    }
    throw new ServiceUnavailableException("This download is not ready. Please try again later. No coins were charged.");
  }

  /**
   * Resolve exact video & optional separate audio playlist URLs and whether each uses fMP4
   * (`.m4s` + `#EXT-X-MAP`) vs MPEG-TS (`.ts`). Crucially, `-bsf:a aac_adtstoasc` must ONLY
   * be applied to MPEG-TS ADTS AAC — applying it to fMP4 AAC breaks or strips sound!
   */
  private async resolveHlsInputs(source: DownloadSource): Promise<{
    videoUrl: string;
    audioUrl: string | null;
    audioIsFmp4: boolean;
  }> {
    const manifest = await this.fetchPlaylistText(source.url);
    if (!manifest) {
      return { videoUrl: source.url, audioUrl: source.fallbackAudioUrl ?? null, audioIsFmp4: false };
    }

    if (manifest.includes("#EXT-X-STREAM-INF:")) {
      const variantUrl = parseFirstVariantUrl(manifest, source.url) || source.url;
      const tracks = parseMasterAudioTracks(manifest, source.url);
      let chosen: DownloadAudioTrack | undefined;
      if (source.audioLang) {
        const want = source.audioLang.toLowerCase();
        chosen = tracks.find((t) => t.lang === want || t.lang.startsWith(`${want}-`));
      }
      if (!chosen) {
        chosen = tracks.find((t) => t.isDefault) ?? tracks[0];
      }
      const audioUrl = chosen?.uri ?? source.fallbackAudioUrl ?? null;
      if (audioUrl) {
        const audioManifest = await this.fetchPlaylistText(audioUrl);
        return {
          videoUrl: variantUrl,
          audioUrl,
          audioIsFmp4: audioManifest ? isFmp4Playlist(audioManifest) : false,
        };
      }
      const variantManifest = await this.fetchPlaylistText(variantUrl);
      return {
        videoUrl: variantUrl,
        audioUrl: null,
        audioIsFmp4: variantManifest ? isFmp4Playlist(variantManifest) : false,
      };
    }

    // Direct single-rendition media playlist.
    const fmp4 = isFmp4Playlist(manifest);
    if (source.fallbackAudioUrl) {
      const audioManifest = await this.fetchPlaylistText(source.fallbackAudioUrl);
      if (audioManifest) {
        return {
          videoUrl: source.url,
          audioUrl: source.fallbackAudioUrl,
          audioIsFmp4: isFmp4Playlist(audioManifest),
        };
      }
    }
    return { videoUrl: source.url, audioUrl: null, audioIsFmp4: fmp4 };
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

    const resolved = await this.resolveHlsInputs(source);
    const headers = this.requestHeaders();
    const commonIn = [
      "-rw_timeout", "15000000",
      "-user_agent", headers["User-Agent"],
      "-referer", headers.Referer,
      "-protocol_whitelist", "http,https,tcp,tls,crypto,data",
    ];

    const ffmpegArgs: string[] = [
      "-nostdin", "-v", "error",
      ...commonIn, "-i", resolved.videoUrl,
    ];

    if (resolved.audioUrl) {
      ffmpegArgs.push(
        ...commonIn, "-i", resolved.audioUrl,
        "-map", "0:v:0", "-map", "1:a:0",
        "-c:v", "copy", "-c:a", "copy",
        ...(resolved.audioIsFmp4 ? [] : ["-bsf:a", "aac_adtstoasc"]),
        "-shortest",
      );
    } else {
      ffmpegArgs.push(
        "-map", "0:v:0", "-map", "0:a:0?",
        "-c", "copy",
        ...(resolved.audioIsFmp4 ? [] : ["-bsf:a", "aac_adtstoasc"]),
      );
    }

    // Remux trusted rendition (+ matched audio track) into a real playable fragmented MP4.
    ffmpegArgs.push("-movflags", "frag_keyframe+empty_moov", "-f", "mp4", "pipe:1");

    res.setHeader("Accept-Ranges", "none");
    const child = spawn(this.ffmpegPath(), ffmpegArgs, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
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
