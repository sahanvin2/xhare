import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { VideoStatus } from "@prisma/client";
import type { Job } from "bullmq";
import { prisma } from "../db";
import { env } from "../env";
import { maybeAutoDubVideo } from "../lib/ai-dubbing";
import { binaryAvailable, probeMedia, runFfmpeg } from "../lib/media";
import { logger } from "../logger";
import { getStorage } from "../providers/storage.provider";
import { getQueue, JOB_NAMES, QUEUE_NAMES } from "../queues";
import type { TranscodeJob } from "../types";

const mediaPrefix = (videoId: string, authorId?: string): string => {
  if (authorId) {
    const cleanAuthor = authorId.replace(/[^a-zA-Z0-9_-]/g, "");
    return `users/${cleanAuthor}/videos/${videoId}`;
  }
  return `media/videos/${videoId}`;
};

interface Rendition {
  name: string;
  /** Target short-side resolution in pixels (the 360..1080 ladder). */
  shortSide: number;
  videoBitrate: string;
  maxrate: string;
  bufsize: string;
  audioBitrate: string;
}

/**
 * Standard adaptive HLS rendition ladder. Higher rungs are dropped when the
 * source is smaller so content is never upscaled.
 */
const LADDER: readonly Rendition[] = [
  { name: "360p", shortSide: 360, videoBitrate: "800k", maxrate: "900k", bufsize: "1600k", audioBitrate: "96k" },
  { name: "480p", shortSide: 480, videoBitrate: "1400k", maxrate: "1540k", bufsize: "2800k", audioBitrate: "128k" },
  { name: "720p", shortSide: 720, videoBitrate: "2600k", maxrate: "2900k", bufsize: "5200k", audioBitrate: "128k" },
  { name: "1080p", shortSide: 1080, videoBitrate: "4800k", maxrate: "5300k", bufsize: "9600k", audioBitrate: "160k" },
];

async function resolveScratchRoot(): Promise<string> {
  const candidates = [
    process.env.TRANSCODE_TMP_DIR,
    "/home/ubuntu/axhare/apps/api/storage/bunny-cache/.tmp",
    path.resolve(process.cwd(), "..", "api", "storage", "bunny-cache", ".tmp"),
  ].filter((v): v is string => Boolean(v));

  for (const dir of candidates) {
    try {
      const parent = path.dirname(dir);
      await fs.access(parent);
      await fs.mkdir(dir, { recursive: true });
      return dir;
    } catch {
      // Try next candidate
    }
  }
  return os.tmpdir();
}

function makeEven(value: number): number {
  return Math.max(2, Math.round(value / 2) * 2);
}

export async function transcodeProcessor(job: Job<TranscodeJob>): Promise<void> {
  const { videoId } = job.data;
  const autoApprove = job.data.autoApprove ?? env.autoApprove;

  const video = await prisma.video.findUnique({ where: { id: videoId } });
  if (!video) throw new Error(`Video ${videoId} not found`);
  if (video.deletedAt || video.status === VideoStatus.REMOVED) {
    logger.info({ videoId }, "transcode: skipping deleted/removed video");
    return;
  }

  const rawAsset = await prisma.videoAsset.findFirst({
    where: { videoId, type: "raw" },
  });
  const authorId = video.authorId;
  const prefix = mediaPrefix(videoId, authorId);
  const hlsPrefix = `${prefix}/hls`;
  const sourceKey = job.data.sourceKey ?? rawAsset?.key ?? `${prefix}/source.mp4`;

  const ffmpegOk = await binaryAvailable(env.ffmpegPath);
  const ffprobeOk = await binaryAvailable(env.ffprobePath);
  if (!ffmpegOk || !ffprobeOk) {
    logger.warn(
      { videoId, ffmpegPath: env.ffmpegPath, ffprobePath: env.ffprobePath },
      "transcode: ffmpeg/ffprobe missing — preserving raw MP4 playback, custom thumbnail, and published status",
    );
    if (video.status === VideoStatus.PROCESSING) {
      await prisma.video.update({
        where: { id: videoId },
        data: {
          status: autoApprove ? VideoStatus.PUBLISHED : VideoStatus.PENDING_REVIEW,
          publishedAt: video.publishedAt ?? (autoApprove ? new Date() : null),
        },
      });
    }
    await enqueueModeration(videoId);
    await job.updateProgress(100);
    return;
  }

  // Keep already-PUBLISHED videos live on raw MP4 while multi-quality HLS encodes in the background!
  await job.updateProgress(5);
  logger.info({ videoId, sourceKey, hlsPrefix, status: video.status }, "transcode: started");

  const scratchRoot = await resolveScratchRoot();
  const workDir = await fs.mkdtemp(path.join(scratchRoot, "xhare-transcode-"));
  const inputPath = path.join(workDir, "source.bin");
  const outDir = path.join(workDir, "hls");

  try {
    await fs.mkdir(outDir, { recursive: true });
    await job.updateProgress(10);
    await getStorage().downloadFile(sourceKey, inputPath);

    await job.updateProgress(20);
    const probe = await probeMedia(inputPath);
    const isPortrait = probe.height >= probe.width;
    const shortSide = Math.min(probe.width, probe.height);
    const renditions = LADDER.filter((rendition) => rendition.shortSide <= shortSide);
    if (renditions.length === 0) renditions.push(LADDER[0]);

    const variantEntries: Array<{
      name: string;
      path: string;
      bandwidth: number;
      width: number;
      height: number;
    }> = [];

    for (let i = 0; i < renditions.length; i += 1) {
      const rendition = renditions[i];
      const width = isPortrait
        ? makeEven(rendition.shortSide)
        : makeEven((rendition.shortSide * probe.width) / probe.height);
      const height = isPortrait
        ? makeEven((rendition.shortSide * probe.height) / probe.width)
        : makeEven(rendition.shortSide);
      const scaleFilter = isPortrait
        ? `scale=${rendition.shortSide}:-2`
        : `scale=-2:${rendition.shortSide}`;
      const playlistPath = path.join(outDir, `${rendition.name}.m3u8`);
      // Segments live alongside <name>.m3u8 in the same folder so relative segment
      // URIs resolve cleanly via Cloudflare R2 (https://cdn.xhare.cc/.../hls/).
      const segmentPattern = path.join(outDir, `${rendition.name}_%05d.ts`);

      const audioArgs = probe.hasAudio
        ? [
            "-map", "0:v:0",
            "-map", "0:a:0",
            "-c:a", "aac",
            "-b:a", rendition.audioBitrate,
            "-ac", "2",
            "-ar", "48000",
          ]
        : ["-map", "0:v:0", "-an"];

      await runFfmpeg([
        "-y",
        "-i", inputPath,
        ...audioArgs,
        "-vf", scaleFilter,
        "-c:v", "libx264",
        "-preset", "superfast",
        "-profile:v", "main",
        "-pix_fmt", "yuv420p",
        "-threads", "2",
        // Aligned, closed GOPs let ABR switch qualities cleanly at 4s segment boundaries.
        "-flags", "+cgop",
        "-sc_threshold", "0",
        "-force_key_frames", "expr:gte(t,n_forced*4)",
        "-b:v", rendition.videoBitrate,
        "-maxrate", rendition.maxrate,
        "-bufsize", rendition.bufsize,
        "-f", "hls",
        "-hls_time", "4",
        "-hls_playlist_type", "vod",
        "-hls_segment_filename", segmentPattern,
        playlistPath,
      ]);

      variantEntries.push({
        name: rendition.name,
        path: `${rendition.name}.m3u8`,
        bandwidth:
          parseBitrate(rendition.videoBitrate) +
          (probe.hasAudio ? parseBitrate(rendition.audioBitrate) : 0),
        width,
        height,
      });

      await job.updateProgress(20 + Math.round(((i + 1) / renditions.length) * 55));
    }

    await writeMasterPlaylist(outDir, variantEntries);

    // Only extract a thumbnail frame if the creator did not upload a custom cover.
    let generatedThumbKey: string | null = null;
    if (!video.thumbKey) {
      const thumbSecond = probe.durationMs > 2000 ? "00:00:01" : "00:00:00";
      await runFfmpeg([
        "-y",
        "-ss", thumbSecond,
        "-i", inputPath,
        "-frames:v", "1",
        "-vf", "scale=1080:-2",
        path.join(outDir, "thumb.jpg"),
      ]);
      generatedThumbKey = `${hlsPrefix}/thumb.jpg`;
    }
    await job.updateProgress(80);

    const uploaded = await getStorage().uploadDirectory(outDir, hlsPrefix);
    logger.info(
      { videoId, uploadedCount: uploaded.length, hlsPrefix, renditions: variantEntries.map((v) => v.name) },
      "transcode: uploaded multi-quality HLS to R2",
    );

    const masterRelKey = `${hlsPrefix}/master.m3u8`;
    const masterUrl = getStorage().publicUrl(masterRelKey);

    // Persist master HLS + every real rendition variant so both Web (hls.js) and
    // Mobile (ExoPlayer / XhareVideo.fromJson) immediately display quality options.
    await prisma.$transaction(async (tx) => {
      await tx.videoAsset.deleteMany({
        where: {
          videoId,
          OR: [
            { type: "hls" },
            { type: { startsWith: "hls_" } },
            { type: { startsWith: "mp4_" } },
          ],
        },
      });
      await tx.videoAsset.createMany({
        data: [
          {
            videoId,
            type: "hls",
            key: masterRelKey,
            url: masterUrl,
            width: probe.width,
            height: probe.height,
          },
          ...variantEntries.map((entry) => ({
            videoId,
            type: `hls_${entry.name}`,
            key: `${hlsPrefix}/${entry.path}`,
            url: getStorage().publicUrl(`${hlsPrefix}/${entry.path}`),
            width: entry.width,
            height: entry.height,
          })),
        ],
      });
    });

    const nextStatusPatch =
      video.status === VideoStatus.PROCESSING
        ? {
            status: autoApprove ? VideoStatus.PUBLISHED : VideoStatus.PENDING_REVIEW,
            publishedAt: video.publishedAt ?? (autoApprove ? new Date() : null),
          }
        : {};

    await prisma.video.update({
      where: { id: videoId },
      data: {
        hlsKey: masterUrl,
        ...(generatedThumbKey ? { thumbKey: getStorage().publicUrl(generatedThumbKey) } : {}),
        width: probe.width,
        height: probe.height,
        ...(probe.durationMs > 0 ? { durationMs: probe.durationMs } : {}),
        ...nextStatusPatch,
      },
    });

    await enqueueModeration(videoId);
    await enqueueFingerprint(videoId);
    await job.updateProgress(92);

    // Best-effort auto English transcription + Sinhala dubbing + EN/SI subtitles
    // using local already-encoded renditions before scratch cleanup (never blocks upload).
    try {
      await maybeAutoDubVideo({
        videoId,
        title: video.title ?? video.caption ?? videoId,
        inputPath,
        outDir,
        workDir,
        hlsPrefix,
        durationMs: probe.durationMs,
        hasAudio: probe.hasAudio,
        variantEntries,
        storage: getStorage(),
      });
    } catch (dubErr) {
      logger.warn(
        { videoId, err: dubErr instanceof Error ? dubErr.message : String(dubErr) },
        "ai-dubbing: non-fatal error (original multi-quality HLS remains live)",
      );
    }

    await job.updateProgress(100);
    logger.info(
      {
        videoId,
        width: probe.width,
        height: probe.height,
        durationMs: probe.durationMs,
        renditions: variantEntries.map((v) => v.name),
        masterUrl,
      },
      "transcode: complete",
    );
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function writeMasterPlaylist(
  outDir: string,
  entries: Array<{ name: string; path: string; bandwidth: number; width: number; height: number }>,
): Promise<void> {
  const lines = ["#EXTM3U", "#EXT-X-VERSION:3", "#EXT-X-INDEPENDENT-SEGMENTS"];
  for (const entry of entries) {
    lines.push(
      `#EXT-X-STREAM-INF:BANDWIDTH=${entry.bandwidth},RESOLUTION=${entry.width}x${entry.height},NAME="${entry.name}"`,
    );
    lines.push(entry.path);
  }
  lines.push("");
  await fs.writeFile(path.join(outDir, "master.m3u8"), lines.join("\n"), "utf8");
}

function parseBitrate(value: string): number {
  const match = /^(\d+(?:\.\d+)?)([kKmM]?)$/.exec(value);
  if (!match) return 0;
  const number = Number(match[1]);
  const suffix = match[2] ? match[2].toLowerCase() : "";
  if (suffix === "m") return Math.round(number * 1_000_000);
  return Math.round(number * 1000);
}

async function enqueueModeration(videoId: string): Promise<void> {
  await getQueue(QUEUE_NAMES.MODERATION).add(JOB_NAMES.MODERATE_CONTENT, {
    targetType: "video",
    targetId: videoId,
  });
}

async function enqueueFingerprint(videoId: string): Promise<void> {
  await getQueue(QUEUE_NAMES.FINGERPRINT).add(JOB_NAMES.FINGERPRINT_VIDEO, { videoId });
}
