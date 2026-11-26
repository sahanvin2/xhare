import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { VideoStatus } from "@prisma/client";
import type { Job } from "bullmq";
import { prisma } from "../db";
import { env } from "../env";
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
const masterKey = (videoId: string, authorId?: string): string =>
  `${mediaPrefix(videoId, authorId)}/master.m3u8`;
const thumbKey = (videoId: string, authorId?: string): string =>
  `${mediaPrefix(videoId, authorId)}/thumb.jpg`;

interface Rendition {
  name: string;
  /** Target short-side resolution in pixels (the 240..1080 ladder). */
  shortSide: number;
  videoBitrate: string;
  maxrate: string;
  bufsize: string;
  audioBitrate: string;
}

/**
 * Standard HLS rendition ladder. Higher rungs are dropped when the source is
 * smaller, so content is never upscaled.
 */
const LADDER: readonly Rendition[] = [
  { name: "240p", shortSide: 240, videoBitrate: "400k", maxrate: "440k", bufsize: "800k", audioBitrate: "96k" },
  { name: "360p", shortSide: 360, videoBitrate: "800k", maxrate: "880k", bufsize: "1600k", audioBitrate: "128k" },
  { name: "480p", shortSide: 480, videoBitrate: "1400k", maxrate: "1540k", bufsize: "2800k", audioBitrate: "128k" },
  { name: "720p", shortSide: 720, videoBitrate: "2800k", maxrate: "3080k", bufsize: "5600k", audioBitrate: "128k" },
  { name: "1080p", shortSide: 1080, videoBitrate: "5000k", maxrate: "5500k", bufsize: "10000k", audioBitrate: "192k" },
];

export async function transcodeProcessor(job: Job<TranscodeJob>): Promise<void> {
  const { videoId } = job.data;
  const autoApprove = job.data.autoApprove ?? env.autoApprove;

  const video = await prisma.video.findUnique({ where: { id: videoId } });
  if (!video) throw new Error(`Video ${videoId} not found`);

  const rawAsset = await prisma.videoAsset.findFirst({
    where: { videoId, type: "raw" },
  });
  const authorId = video.authorId;
  const prefix = mediaPrefix(videoId, authorId);
  const sourceKey = job.data.sourceKey ?? rawAsset?.key ?? `${prefix}/source.mp4`;

  const ffmpegOk = await binaryAvailable(env.ffmpegPath);
  const ffprobeOk = await binaryAvailable(env.ffprobePath);
  if (!ffmpegOk || !ffprobeOk) {
    logger.warn(
      { videoId, ffmpegPath: env.ffmpegPath, ffprobePath: env.ffprobePath },
      "transcode: ffmpeg/ffprobe missing — preserving raw MP4 playback, custom thumbnail, and published status",
    );
    await prisma.video.update({
      where: { id: videoId },
      data: {
        status: video.status === VideoStatus.PUBLISHED || autoApprove
          ? VideoStatus.PUBLISHED
          : VideoStatus.PENDING_REVIEW,
        publishedAt: video.publishedAt ?? (video.status === VideoStatus.PUBLISHED || autoApprove ? new Date() : null),
      },
    });
    await enqueueModeration(videoId);
    await job.updateProgress(100);
    return;
  }

  await prisma.video.update({
    where: { id: videoId },
    data: { status: VideoStatus.PROCESSING },
  });
  await job.updateProgress(5);
  logger.info({ videoId, sourceKey, prefix }, "transcode: started");

  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), "xhare-transcode-"));
  const inputPath = path.join(workDir, "source.bin");
  const outDir = path.join(workDir, "media", "videos", videoId);
  const segmentsDir = path.join(outDir, "segments");

  try {
    await fs.mkdir(segmentsDir, { recursive: true });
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
        ? rendition.shortSide
        : Math.round((rendition.shortSide * probe.width) / probe.height);
      const height = isPortrait
        ? Math.round((rendition.shortSide * probe.height) / probe.width)
        : rendition.shortSide;
      const scaleFilter = isPortrait
        ? `scale=${rendition.shortSide}:-2`
        : `scale=-2:${rendition.shortSide}`;
      const playlistPath = path.join(outDir, `${rendition.name}.m3u8`);
      const segmentPattern = path.join(segmentsDir, `${rendition.name}_%05d.ts`);

      await runFfmpeg([
        "-y",
        "-i", inputPath,
        "-vf", scaleFilter,
        "-c:v", "libx264",
        "-preset", "veryfast",
        "-profile:v", "main",
        // Aligned, closed GOPs let ABR change renditions at segment boundaries.
        "-flags", "+cgop",
        "-sc_threshold", "0",
        "-force_key_frames", "expr:gte(t,n_forced*4)",
        "-b:v", rendition.videoBitrate,
        "-maxrate", rendition.maxrate,
        "-bufsize", rendition.bufsize,
        "-c:a", "aac",
        "-b:a", rendition.audioBitrate,
        "-ac", "2",
        // EBU R128 loudness normalization. Single-pass here for throughput; a
        // two-pass loudnorm (first pass measuring, second pass applying) gives
        // tighter LUFS conformance for premium content.
        "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
        "-f", "hls",
        "-hls_time", "4",
        "-hls_playlist_type", "vod",
        "-hls_segment_filename", segmentPattern,
        playlistPath,
      ]);

      if (rendition.name === "480p" || rendition.name === "720p") {
        await runFfmpeg([
          "-y", "-i", playlistPath, "-map", "0:v:0", "-map", "0:a:0?",
          "-c", "copy", "-bsf:a", "aac_adtstoasc", "-movflags", "+faststart", path.join(outDir, `${rendition.name}.mp4`),
        ]);
      }

      variantEntries.push({
        name: rendition.name,
        path: `${rendition.name}.m3u8`,
        bandwidth: parseBitrate(rendition.videoBitrate) + parseBitrate(rendition.audioBitrate),
        width,
        height,
      });

      await job.updateProgress(20 + Math.round(((i + 1) / renditions.length) * 50));
    }

    await writeMasterPlaylist(outDir, variantEntries);

    // Thumbnail: a single frame one second in, scaled to a 1080-wide still.
    await runFfmpeg([
      "-y",
      "-i", inputPath,
      "-ss", "00:00:01",
      "-frames:v", "1",
      "-vf", "scale=1080:-2",
      path.join(outDir, "thumb.jpg"),
    ]);
    await job.updateProgress(80);

    const uploaded = await getStorage().uploadDirectory(outDir, prefix);
    logger.info({ videoId, uploadedCount: uploaded.length, prefix }, "transcode: uploaded HLS + thumbnail");

    // Persist real variants so playback/download menus never invent unavailable resolutions.
    await prisma.$transaction(async (tx) => {
      await tx.videoAsset.deleteMany({ where: {
        videoId, OR: [{ type: { startsWith: "hls_" } }, { type: { startsWith: "mp4_" } }],
      } });
      await tx.videoAsset.createMany({ data: variantEntries.flatMap((entry) => {
        const hls = { videoId, type: `hls_${entry.name}`, key: `${prefix}/${entry.path}`,
          url: getStorage().publicUrl(`${prefix}/${entry.path}`), width: entry.width, height: entry.height };
        return entry.name === "480p" || entry.name === "720p"
          ? [hls, { ...hls, type: `mp4_${entry.name}`, key: `${prefix}/${entry.name}.mp4`,
              url: getStorage().publicUrl(`${prefix}/${entry.name}.mp4`) }]
          : [hls];
      }) });
    });

    await prisma.video.update({
      where: { id: videoId },
      data: {
        hlsKey: masterKey(videoId, authorId),
        ...(video.thumbKey ? {} : { thumbKey: thumbKey(videoId, authorId) }),
        width: probe.width,
        height: probe.height,
        durationMs: probe.durationMs,
        status: autoApprove ? VideoStatus.PUBLISHED : VideoStatus.PENDING_REVIEW,
        publishedAt: autoApprove ? new Date() : null,
      },
    });

    await enqueueModeration(videoId);
    await enqueueFingerprint(videoId);
    await job.updateProgress(100);
    logger.info(
      { videoId, width: probe.width, height: probe.height, durationMs: probe.durationMs },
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
