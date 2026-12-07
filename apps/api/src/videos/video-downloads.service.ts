import {
  BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException,
  ServiceUnavailableException, UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { z } from "zod";
import type { Response } from "express";
import { PrismaService } from "../prisma/prisma.service";
import { STORAGE_PROVIDER, type StorageProvider } from "../common/providers/storage.provider";
import { DownloadMediaService } from "./download-media.service";
import {
  DOWNLOAD_QUALITIES, downloadCoinCost, downloadReceiptId, signDownloadTicket, verifyDownloadTicket,
  type DownloadQuality,
} from "./download-policy";

const requestSchema = z.object({
  quality: z.enum(DOWNLOAD_QUALITIES).default("480p"),
  audioLang: z.string().regex(/^[a-z]{2,5}$/i).optional(),
}).strict();

@Injectable()
export class VideoDownloadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
    private readonly media: DownloadMediaService,
  ) {}

  private secret(): string {
    const secret = this.config.get<string>("DOWNLOAD_TICKET_SECRET") || this.config.get<string>("JWT_ACCESS_SECRET");
    if (!secret) throw new ServiceUnavailableException("Downloads are not configured yet.");
    return secret;
  }

  private async video(videoId: string, userId?: string) {
    const video = await this.prisma.client.video.findUnique({
      where: { id: videoId },
      include: {
        assets: true,
        author: { select: { displayName: true, username: true } },
      },
    });
    if (!video || video.deletedAt || video.status !== "PUBLISHED") throw new NotFoundException("Video is not available for download.");
    if (!video.allowSave) throw new ForbiddenException("Downloads are disabled by the creator.");
    if (video.visibility === "PRIVATE" && video.authorId !== userId) throw new NotFoundException("Video not found.");
    if (video.visibility === "FOLLOWERS" && video.authorId !== userId) {
      const follows = userId && await this.prisma.client.follow.findUnique({
        where: { followerId_targetUserId: { followerId: userId, targetUserId: video.authorId } },
      });
      if (!follows) throw new NotFoundException("Video not found.");
    }
    if (userId) {
      const [user, blocked] = await Promise.all([
        this.prisma.client.user.findUnique({ where: { id: userId }, select: { isSuspended: true } }),
        this.prisma.client.block.findFirst({ where: { OR: [
          { blockerId: userId, blockedId: video.authorId }, { blockerId: video.authorId, blockedId: userId },
        ] } }),
      ]);
      if (!user || user.isSuspended || blocked) throw new ForbiddenException("Video is not available for download.");
    }
    return video;
  }

  private sources(video: Awaited<ReturnType<VideoDownloadsService["video"]>>) {
    const result = new Map<DownloadQuality, { mp4: string; hls?: string }>();
    const hostname = this.storage.getCdnHostname();
    const storageBase = this.config.get<string>("S3_PUBLIC_URL");
    const storageUrl = storageBase ? new URL(storageBase) : null;
    const trusted = (value: string) => {
      try {
        const url = new URL(value);
        const objectStorage = storageUrl && url.origin === storageUrl.origin &&
          url.pathname.startsWith(`${storageUrl.pathname.replace(/\/+$/, "")}/`);
        return url.protocol === "https:" && (url.hostname === hostname || objectStorage) && !url.username && !url.password;
      }
      catch { return false; }
    };
    // Include every encoded rendition from 144p up to 4K 2160p.
    for (const asset of video.assets) {
      const match = /^(hls|mp4)_(144p|240p|360p|480p|720p|1080p|1440p|2160p)$/.exec(asset.type);
      if (!match) continue;
      const quality = match[2] as DownloadQuality;
      const url = asset.url?.startsWith("https://") ? asset.url : this.storage.publicUrl(asset.key);
      if (!trusted(url)) continue;
      if (match[1] === "mp4") result.set(quality, { ...result.get(quality), mp4: url });
      else {
        const mp4 = /\/\d+p\/video\.m3u8(?:\?.*)?$/.test(url)
          ? url.replace(/\/\d+p\/video\.m3u8(?:\?.*)?$/, `/play_${quality}.mp4`)
          : url.replace(/\.m3u8(?:\?.*)?$/, ".mp4");
        result.set(quality, { mp4: result.get(quality)?.mp4 || mp4, hls: url });
      }
    }
    // Progressive / raw MP4 uploads are always downloadable in their full native resolution.
    const raw = video.assets.find((a) => a.type === "raw" || a.type === "mp4");
    if (raw) {
      const shortSide = Math.min(video.width || 0, video.height || 0);
      const quality: DownloadQuality =
        shortSide >= 2160
          ? "2160p"
          : shortSide >= 1440
            ? "1440p"
            : shortSide >= 1080
              ? "1080p"
              : shortSide >= 720
                ? "720p"
                : shortSide >= 480
                  ? "480p"
                  : shortSide >= 360
                    ? "360p"
                    : shortSide > 0
                      ? "240p"
                      : "original";
      const url = raw.url?.startsWith("https://") ? raw.url : this.storage.publicUrl(raw.key);
      if (trusted(url) && /\.mp4(?:$|\?)/i.test(url) && !result.has(quality)) {
        result.set(quality, { mp4: url });
      }
    }
    return result;
  }

  private masterHlsUrl(video: { hlsKey: string | null; assets: Array<{ type: string; key: string; url: string | null }> }): string | undefined {
    const hlsAsset = video.assets.find((a) => a.type === "hls");
    if (hlsAsset) {
      const candidate = hlsAsset.url?.startsWith("https://") ? hlsAsset.url : this.storage.publicUrl(hlsAsset.key);
      if (candidate.startsWith("https://")) return candidate;
    }
    if (video.hlsKey?.startsWith("https://")) return video.hlsKey;
    return undefined;
  }

  private async resolveFallbackAudioUrl(
    video: Awaited<ReturnType<VideoDownloadsService["video"]>>,
    sourceHls: string | undefined,
    audioLang?: string,
  ): Promise<string | undefined> {
    if (!sourceHls) return undefined;
    const masterUrl = this.masterHlsUrl(video);
    if (!masterUrl) return undefined;
    const tracks = await this.media.listAudioTracks(masterUrl);
    if (tracks.length === 0) return undefined;
    if (audioLang) {
      const want = audioLang.toLowerCase();
      const matched = tracks.find((t) => t.lang === want || t.lang.startsWith(`${want}-`));
      if (matched) return matched.uri;
    }
    return (tracks.find((t) => t.isDefault) ?? tracks[0])?.uri;
  }

  async options(videoId: string, userId?: string) {
    const video = await this.video(videoId, userId);
    const sourcesMap = this.sources(video);
    const sampleHls = this.masterHlsUrl(video) ?? [...sourcesMap.values()].find((s) => s.hls)?.hls;
    const [wallet, audioTracks] = await Promise.all([
      userId ? this.prisma.client.wallet.findUnique({ where: { userId } }) : Promise.resolve(null),
      typeof this.media.listAudioTracks === "function" ? this.media.listAudioTracks(sampleHls) : Promise.resolve([]),
    ]);
    const rank = (q: DownloadQuality) => (q === "original" ? 9999 : parseInt(q, 10) || 0);
    const thumbAsset = video.assets.find((a) => a.type === "thumbnail" || a.type === "poster" || a.type === "thumb");
    const thumbUrl = thumbAsset?.url?.startsWith("https://")
      ? thumbAsset.url
      : thumbAsset?.key
        ? this.storage.publicUrl(thumbAsset.key)
        : video.thumbKey
          ? (video.thumbKey.startsWith("https://") ? video.thumbKey : this.storage.publicUrl(video.thumbKey))
          : "";
    return {
      videoId,
      title: video.title || video.caption || "XHARE Video",
      authorName: video.author?.displayName || video.author?.username || "XHARE",
      thumbUrl,
      durationMs: video.durationMs,
      balanceCoins: wallet?.balanceCoins ?? 0,
      pricing: "All resolutions up to highest quality are free with full audio",
      audioTracks: audioTracks.map((t) => ({ lang: t.lang, label: t.label, isDefault: t.isDefault })),
      qualities: [...sourcesMap.keys()]
        .sort((a, b) => rank(b) - rank(a))
        .map((quality) => ({
          quality,
          costCoins: 0,
          unlocked: true,
          available: true,
        })),
    };
  }

  async create(videoId: string, userId: string | undefined, raw: unknown) {
    const parsed = requestSchema.safeParse(raw);
    if (!parsed.success) throw new BadRequestException("Choose an available video quality.");
    const { quality, audioLang: rawLang } = parsed.data;
    const audioLang = rawLang?.toLowerCase();
    const video = await this.video(videoId, userId);
    const source = this.sources(video).get(quality);
    if (!source) throw new NotFoundException("This resolution is not available for download yet.");
    const secret = this.secret();
    const prepareOpts = audioLang ? { audioLang } : undefined;
    await (prepareOpts ? this.media.prepare(source.mp4, source.hls, prepareOpts) : this.media.prepare(source.mp4, source.hls));
    const expiresAt = Date.now() + 30 * 60_000;
    const ticket = signDownloadTicket(
      audioLang ? { videoId, quality, audioLang, userId, expiresAt } : { videoId, quality, userId, expiresAt },
      secret,
    );
    return { videoId, quality, ...(audioLang ? { audioLang } : {}), chargedCoins: 0, expiresAt, ticket };
  }

  private async unlock(userId: string, videoId: string, costCoins: number): Promise<number> {
    const id = downloadReceiptId(userId, videoId);
    try {
      return await this.prisma.client.$transaction(async (tx) => {
        // Lock this wallet before checking the receipt. Concurrent retries cannot double-charge.
        await tx.$queryRaw`SELECT id FROM wallets WHERE user_id = ${userId} FOR UPDATE`;
        if (await tx.coinLedgerEntry.findUnique({ where: { id } })) return 0;
        const debit = await tx.wallet.updateMany({
          where: { userId, balanceCoins: { gte: costCoins } },
          data: { balanceCoins: { decrement: costCoins }, totalSpentCoins: { increment: costCoins } },
        });
        if (debit.count !== 1) throw new ForbiddenException("Insufficient coins. Download 480p for free.");
        const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId } });
        await tx.coinLedgerEntry.create({ data: {
          id, userId, type: "SPEND", amount: -costCoins, balanceAfter: wallet.balanceCoins,
          relatedId: videoId, reason: `Unlocked 720p download (${costCoins} coin${costCoins === 1 ? "" : "s"})`,
        } });
        return costCoins;
      });
    } catch (error) {
      // The primary key is an additional safeguard for duplicate unlocks.
      if ((error as { code?: string }).code === "P2002" &&
          await this.prisma.client.coinLedgerEntry.findUnique({ where: { id } })) return 0;
      throw error;
    }
  }

  async send(videoId: string, ticket: string, res: Response, range?: string) {
    let grant;
    try { grant = verifyDownloadTicket(ticket, this.secret()); }
    catch { throw new UnauthorizedException("Download link expired or invalid. Please request another download."); }
    if (grant.videoId !== videoId) throw new UnauthorizedException("Invalid download link.");
    const video = await this.video(videoId, grant.userId);
    const source = this.sources(video).get(grant.quality);
    if (!source) throw new NotFoundException("This download is no longer available.");
    const fallbackAudioUrl =
      typeof this.media.listAudioTracks === "function"
        ? await this.resolveFallbackAudioUrl(video, source.hls, grant.audioLang)
        : undefined;
    const prepared = await this.media.prepare(
      source.mp4,
      source.hls,
      grant.audioLang || fallbackAudioUrl ? { audioLang: grant.audioLang, fallbackAudioUrl } : undefined,
    );
    const title = (video.title || `xhare-${video.id}`).replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 60);
    const langSuffix = grant.audioLang && grant.audioLang !== "en" ? `-${grant.audioLang}` : "";
    await this.media.send(prepared, `${title}-${grant.quality}${langSuffix}.mp4`, res, range);
  }

  /**
   * Returns a lightweight rewritten HLS v7 master/wrapper playlist (<1 KB) where only
   * the requested `lang` (e.g. `si` or `en`) audio track is retained with
   * `DEFAULT=YES,AUTOSELECT=YES` (non-matching audio tracks are omitted so Android
   * ExoPlayer on English-locale devices cannot override DEFAULT=YES back to English)
   * and all URIs are resolved to direct CDN URLs (`https://cdn.xhare.cc/...`).
   */
  async buildAudioSelectedPlaylist(videoId: string, rawLang: string, rawQuality?: string): Promise<string> {
    const video = await this.prisma.client.video.findUnique({
      where: { id: videoId },
      include: { assets: true },
    });
    if (!video || video.deletedAt || video.status !== "PUBLISHED") {
      throw new NotFoundException("Video not found.");
    }
    const cleanQuality = (rawQuality || "").trim().toLowerCase();
    const targetHeight = /^\d{3,4}p$/.test(cleanQuality) ? parseInt(cleanQuality, 10) : 0;
    let baseUrl = this.masterHlsUrl(video);
    let text = baseUrl ? await this.media.fetchPlaylistText(baseUrl) : null;
    // Only fall back to standalone variant playlist when master lacks external audio tracks.
    if (targetHeight > 0 && (!text || !text.includes("TYPE=AUDIO"))) {
      const qAsset = video.assets.find((a) => a.type === `hls_${cleanQuality}`);
      if (qAsset) {
        const candidate = qAsset.url?.startsWith("https://") ? qAsset.url : this.storage.publicUrl(qAsset.key);
        if (candidate.startsWith("https://")) {
          const qText = await this.media.fetchPlaylistText(candidate);
          if (qText) {
            baseUrl = candidate;
            text = qText;
          }
        }
      }
    }
    if (!baseUrl) throw new NotFoundException("HLS playlist unavailable.");
    if (!text) throw new NotFoundException("HLS playlist could not be loaded.");

    const want = (rawLang || "en").trim().toLowerCase().replace(/[^a-z0-9-]/g, "") || "en";
    const matchesAudioLine = (ln: string) => {
      if (new RegExp(`LANGUAGE="${want}(?:-[^"]*)?"`, "i").test(ln)) return true;
      if (want === "si") {
        return /LANGUAGE="sin(?:-[^"]*)?"/i.test(ln) || /NAME="[^"]*(?:sinhala|සිංහල)[^"]*"/i.test(ln);
      }
      if (want === "en") {
        return /LANGUAGE="eng(?:-[^"]*)?"/i.test(ln) || /NAME="[^"]*(?:english|original)[^"]*"/i.test(ln);
      }
      return false;
    };
    const resolveAbs = (uri: string) => {
      try {
        return new URL(uri, baseUrl).toString();
      } catch {
        return uri;
      }
    };

    const lines = text.split(/\r?\n/);
    const hasWantLang = lines.some(
      (ln) => ln.startsWith("#EXT-X-MEDIA:") && ln.includes("TYPE=AUDIO") && matchesAudioLine(ln),
    );
    const hasTargetVariant =
      targetHeight > 0 &&
      lines.some(
        (ln) =>
          ln.startsWith("#EXT-X-STREAM-INF:") &&
          new RegExp(`RESOLUTION=\\d+x${targetHeight}(?:[^0-9]|$)`, "i").test(ln),
      );

    const out: string[] = [];
    let skipNextUri = false;
    for (const raw of lines) {
      const ln = raw.trim();
      if (!ln) {
        out.push("");
        continue;
      }
      if (skipNextUri) {
        if (!ln.startsWith("#")) {
          skipNextUri = false;
          continue;
        }
        skipNextUri = false;
      }
      if (ln.startsWith("#EXT-X-MEDIA:") && ln.includes("TYPE=AUDIO")) {
        let updated = ln.replace(/URI="([^"]+)"/g, (_, u: string) => `URI="${resolveAbs(u)}"`);
        if (hasWantLang) {
          if (!matchesAudioLine(updated)) {
            continue;
          }
          if (/DEFAULT=(?:YES|NO)/.test(updated)) {
            updated = updated.replace(/DEFAULT=(?:YES|NO)/, "DEFAULT=YES");
          } else {
            updated += ",DEFAULT=YES";
          }
          if (/AUTOSELECT=(?:YES|NO)/.test(updated)) {
            updated = updated.replace(/AUTOSELECT=(?:YES|NO)/, "AUTOSELECT=YES");
          } else {
            updated += ",AUTOSELECT=YES";
          }
        }
        out.push(updated);
        continue;
      }
      if (hasTargetVariant && ln.startsWith("#EXT-X-STREAM-INF:")) {
        const isMatch = new RegExp(`RESOLUTION=\\d+x${targetHeight}(?:[^0-9]|$)`, "i").test(ln);
        if (!isMatch) {
          skipNextUri = true;
          continue;
        }
        out.push(ln);
        continue;
      }
      if (ln.startsWith("#EXT-X-MAP:")) {
        out.push(ln.replace(/URI="([^"]+)"/g, (_, u: string) => `URI="${resolveAbs(u)}"`));
        continue;
      }
      if (ln.startsWith("#")) {
        out.push(ln);
        continue;
      }
      out.push(resolveAbs(ln));
    }
    return `${out.join("\n").trimEnd()}\n`;
  }
}
