import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const DOWNLOAD_QUALITIES = ["240p", "360p", "480p", "720p"] as const;
export type DownloadQuality = (typeof DOWNLOAD_QUALITIES)[number];

/** Unknown durations must never silently produce a free HD download. */
export function downloadCoinCost(durationMs: number): number {
  if (!Number.isSafeInteger(durationMs) || durationMs <= 0) {
    throw new Error("Video duration is not available yet.");
  }
  return Math.ceil(durationMs / 3_600_000);
}

export function downloadReceiptId(userId: string, videoId: string): string {
  return `download_${createHash("sha256").update(JSON.stringify([userId, videoId, "720p"])).digest("hex")}`;
}

export interface DownloadTicket {
  videoId: string;
  quality: DownloadQuality;
  audioLang?: string;
  userId?: string;
  expiresAt: number;
}

export function signDownloadTicket(ticket: DownloadTicket, secret: string): string {
  const payload = Buffer.from(JSON.stringify(ticket)).toString("base64url");
  return `${payload}.${createHmac("sha256", secret).update(payload).digest("base64url")}`;
}

export function verifyDownloadTicket(value: string, secret: string, now = Date.now()): DownloadTicket {
  if (value.length > 2048) throw new Error("Invalid download ticket.");
  const [payload, signature, extra] = value.split(".");
  if (!payload || !signature || extra) throw new Error("Invalid download ticket.");
  const expected = createHmac("sha256", secret).update(payload).digest();
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    throw new Error("Invalid download ticket.");
  }
  const ticket = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as DownloadTicket;
  if (!ticket || typeof ticket.videoId !== "string" || !ticket.videoId ||
      !DOWNLOAD_QUALITIES.includes(ticket.quality) || !Number.isSafeInteger(ticket.expiresAt) ||
      ticket.expiresAt <= now || (ticket.userId !== undefined && typeof ticket.userId !== "string") ||
      (ticket.audioLang !== undefined && (typeof ticket.audioLang !== "string" || !/^[a-z]{2,5}$/i.test(ticket.audioLang))) ||
      (ticket.quality === "720p" && !ticket.userId)) {
    throw new Error("Invalid or expired download ticket.");
  }
  return ticket;
}
