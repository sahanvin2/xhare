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
    const video = await this.prisma.client.video.findUnique({ where: { id: videoId }, include: { assets: true } });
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
    // Only use measured/encoded assets belonging to this database video.
    for (const asset of video.assets) {
      const match = /^(hls|mp4)_(240p|360p|480p|720p)$/.exec(asset.type);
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
    // Older progressive videos are free only when their stored dimensions prove SD quality.
    const shortSide = Math.min(video.width || 0, video.height || 0);
    if (shortSide > 0 && shortSide <= 480) {
      const raw = video.assets.find((a) => a.type === "raw" || a.type === "mp4");
      if (raw) {
        const quality: DownloadQuality = shortSide <= 240 ? "240p" : shortSide <= 360 ? "360p" : "480p";
        const url = this.storage.publicUrl(raw.key);
        if (trusted(url) && /\.mp4(?:$|\?)/i.test(url) && !result.has(quality)) result.set(quality, { mp4: url });
      }
    }
    return result;
  }

  private masterHlsUrl(video: Awaited<ReturnType<VideoDownloadsService["video"]>>): string | undefined {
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
    const [wallet, receipt, audioTracks] = await Promise.all([
      userId ? this.prisma.client.wallet.findUnique({ where: { userId } }) : Promise.resolve(null),
      userId ? this.prisma.client.coinLedgerEntry.findUnique({ where: { id: downloadReceiptId(userId, videoId) } }) : Promise.resolve(null),
      typeof this.media.listAudioTracks === "function" ? this.media.listAudioTracks(sampleHls) : Promise.resolve([]),
    ]);
    const validDuration = Number.isSafeInteger(video.durationMs) && video.durationMs > 0;
    return {
      videoId, durationMs: video.durationMs, balanceCoins: wallet?.balanceCoins ?? 0,
      pricing: "1 coin per started hour; 480p and below are free",
      audioTracks: audioTracks.map((t) => ({ lang: t.lang, label: t.label, isDefault: t.isDefault })),
      qualities: [...sourcesMap.keys()].sort((a, b) => parseInt(b) - parseInt(a)).map((quality) => ({
        quality, costCoins: quality === "720p" ? (validDuration ? downloadCoinCost(video.durationMs) : null) : 0,
        unlocked: quality === "720p" && Boolean(receipt),
        available: quality !== "720p" || validDuration,
      })),
    };
  }

  async create(videoId: string, userId: string | undefined, raw: unknown) {
    const parsed = requestSchema.safeParse(raw);
    if (!parsed.success) throw new BadRequestException("Choose 240p, 360p, 480p, or 720p.");
    const { quality, audioLang: rawLang } = parsed.data;
    const audioLang = rawLang?.toLowerCase();
    const video = await this.video(videoId, userId);
    const source = this.sources(video).get(quality);
    if (!source) throw new NotFoundException("This resolution is not available for download yet.");
    const secret = this.secret();
    let costCoins = 0;
    if (quality === "720p") {
      if (!userId) throw new UnauthorizedException("Log in to unlock a 720p download.");
      try { costCoins = downloadCoinCost(video.durationMs); }
      catch { throw new ServiceUnavailableException("Video duration is still being checked. Please try again later."); }
      const receipt = await this.prisma.client.coinLedgerEntry.findUnique({ where: { id: downloadReceiptId(userId, videoId) } });
      const wallet = await this.prisma.client.wallet.findUnique({ where: { userId } });
      if (!receipt && (wallet?.balanceCoins ?? 0) < costCoins) {
        throw new ForbiddenException(`720p requires ${costCoins} coin${costCoins === 1 ? "" : "s"}. Your balance is too low. You can download 480p for free.`);
      }
    }
    // No debit until the actual rendition and its delivery path have been checked.
    const prepareOpts = audioLang ? { audioLang } : undefined;
    await (prepareOpts ? this.media.prepare(source.mp4, source.hls, prepareOpts) : this.media.prepare(source.mp4, source.hls));
    const chargedCoins = quality === "720p" ? await this.unlock(userId!, videoId, costCoins) : 0;
    const expiresAt = Date.now() + 10 * 60_000;
    const ticket = signDownloadTicket(
      audioLang ? { videoId, quality, audioLang, userId, expiresAt } : { videoId, quality, userId, expiresAt },
      secret,
    );
    return { videoId, quality, ...(audioLang ? { audioLang } : {}), chargedCoins, expiresAt, ticket };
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
    if (grant.quality === "720p" && !await this.prisma.client.coinLedgerEntry.findUnique({
      where: { id: downloadReceiptId(grant.userId!, videoId) },
    })) throw new ForbiddenException("Unlock this download first.");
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
   * Returns a lightweight rewritten HLS v7 master/wrapper playlist (<1 KB) where the
   * requested `lang` (e.g. `si` or `en`) is flipped to `DEFAULT=YES,AUTOSELECT=YES` and
   * all URIs are resolved to direct CDN URLs (`https://cdn.xhare.cc/...`) so native
   * ExoPlayer / AVPlayer switches audio tracks with zero segment traffic on the VPS.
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
    let baseUrl = this.masterHlsUrl(video);
    if (cleanQuality && /^\d{3,4}p$/.test(cleanQuality)) {
      const qAsset = video.assets.find((a) => a.type === `hls_${cleanQuality}`);
      if (qAsset) {
        const candidate = qAsset.url?.startsWith("https://") ? qAsset.url : this.storage.publicUrl(qAsset.key);
        if (candidate.startsWith("https://")) baseUrl = candidate;
      }
    }
    if (!baseUrl) throw new NotFoundException("HLS playlist unavailable.");
    const text = await this.media.fetchPlaylistText(baseUrl);
    if (!text) throw new NotFoundException("HLS playlist could not be loaded.");

    const want = (rawLang || "en").trim().toLowerCase();
    const resolveAbs = (uri: string) => {
      try {
        return new URL(uri, baseUrl).toString();
      } catch {
        return uri;
      }
    };

    const lines = text.split(/\r?\n/);
    const hasWantLang = lines.some(
      (ln) =>
        ln.startsWith("#EXT-X-MEDIA:") &&
        ln.includes("TYPE=AUDIO") &&
        new RegExp(`LANGUAGE="${want}(?:-[^"]*)?"`, "i").test(ln),
    );

    const out = lines.map((raw) => {
      const ln = raw.trim();
      if (!ln) return "";
      if (ln.startsWith("#EXT-X-MEDIA:") && ln.includes("TYPE=AUDIO")) {
        let updated = ln.replace(/URI="([^"]+)"/g, (_, u: string) => `URI="${resolveAbs(u)}"`);
        if (hasWantLang) {
          const isMatch = new RegExp(`LANGUAGE="${want}(?:-[^"]*)?"`, "i").test(updated);
          if (/DEFAULT=(?:YES|NO)/.test(updated)) {
            updated = updated.replace(/DEFAULT=(?:YES|NO)/, `DEFAULT=${isMatch ? "YES" : "NO"}`);
          } else {
            updated += `,DEFAULT=${isMatch ? "YES" : "NO"}`;
          }
          if (/AUTOSELECT=(?:YES|NO)/.test(updated)) {
            updated = updated.replace(/AUTOSELECT=(?:YES|NO)/, `AUTOSELECT=${isMatch ? "YES" : "NO"}`);
          }
        }
        return updated;
      }
      if (ln.startsWith("#EXT-X-MAP:")) {
        return ln.replace(/URI="([^"]+)"/g, (_, u: string) => `URI="${resolveAbs(u)}"`);
      }
      if (ln.startsWith("#")) return ln;
      return resolveAbs(ln);
    });
    return `${out.join("\n").trimEnd()}\n`;
  }
}
