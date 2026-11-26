import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { VideoStatus } from "@prisma/client";
import type { Job } from "bullmq";
import { prisma } from "../db";
import { logger } from "../logger";
import { getStorage } from "../providers/storage.provider";
import { DefaultContentFingerprinter, StubRightsRegistry, type RightsMatch } from "../providers/fingerprint.provider";
import type { FingerprintJob } from "../types";

const fingerprinter = new DefaultContentFingerprinter();
const registry = new StubRightsRegistry();

export async function fingerprintProcessor(job: Job<FingerprintJob>): Promise<void> {
  const { videoId } = job.data;

  const video = await prisma.video.findUnique({ where: { id: videoId } });
  if (!video) {
    logger.warn({ videoId }, "fingerprint: video not found");
    return;
  }
  if (!video.hlsKey) {
    logger.warn({ videoId }, "fingerprint: video has no HLS output yet");
    return;
  }

  const sha256 = await computeSha256FromStorage(video.hlsKey);
  const audio = await fingerprinter.audio(videoId);

  await prisma.contentFingerprint.upsert({
    where: { hash: sha256 },
    update: { videoId },
    create: { videoId, hash: sha256, algorithm: "sha256" },
  });

  if (audio.fingerprint) {
    await prisma.contentFingerprint.upsert({
      where: { hash: audio.fingerprint },
      update: { videoId },
      create: { videoId, hash: audio.fingerprint, algorithm: "chromaprint" },
    });
  }

  const match = await registry.lookup({ sha256, audioFingerprint: audio });
  if (match) {
    await applyRightsMatch(video.id, match, sha256);
  } else {
    logger.info({ videoId }, "fingerprint: no rights-holder match");
  }
}

/** Download the object at `key` into a temp file and return its SHA-256. */
async function computeSha256FromStorage(key: string): Promise<string> {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "xhare-fp-"));
  try {
    const localPath = path.join(tempDir, "target.bin");
    await getStorage().downloadFile(key, localPath);
    const bytes = await fs.readFile(localPath);
    return fingerprinter.sha256(bytes);
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * Record a rights-holder match as a pending CopyrightClaim. A "Block" policy
 * also restricts the video immediately; "Monetize"/"Track" are recorded for
 * downstream monetization/analytics and do not change visibility.
 */
async function applyRightsMatch(videoId: string, match: RightsMatch, sha256: string): Promise<void> {
  const fingerprint = await prisma.contentFingerprint.findUnique({ where: { hash: sha256 } });

  await prisma.copyrightClaim.create({
    data: {
      claimantId: match.claimantId,
      videoId,
      contentFingerprintId: fingerprint?.id ?? null,
      status: "PENDING",
      workTitle: match.workTitle ?? null,
      workType: match.workType ?? null,
      proofUrl: match.proofUrl ?? null,
      description: `Automated rights match (policy=${match.policy}) matched by ${match.matchedBy}.`,
    },
  });

  if (match.policy === "Block") {
    await prisma.video.update({
      where: { id: videoId },
      data: { status: VideoStatus.RESTRICTED },
    });
  }

  logger.warn({ videoId, policy: match.policy }, "fingerprint: copyright claim created");
}