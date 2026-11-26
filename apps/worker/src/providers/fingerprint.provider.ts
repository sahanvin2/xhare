import { createHash } from "node:crypto";

/** Acoustic (audio) fingerprint produced from the video's audio track. */
export interface AudioFingerprint {
  algorithm: "chromaprint";
  /**
   * Hex chromaprint string. Empty when the acoustic fingerprint provider is a
   * stub and no real fingerprint was computed.
   */
  fingerprint: string;
  durationSec: number;
}

export interface ContentFingerprinter {
  /** SHA-256 digest of arbitrary bytes. */
  sha256(bytes: Buffer): string;
  /** Acoustic fingerprint of a video's audio track. */
  audio(videoId: string): Promise<AudioFingerprint>;
}

/**
 * Default content fingerprinter. `sha256` is real; `audio` is a stub that
 * returns an empty fingerprint until an `fpcalc` (chromaprint) implementation
 * is wired in — run `fpcalc -json <audio>` over an extracted audio track and
 * return its fingerprint string here.
 */
export class DefaultContentFingerprinter implements ContentFingerprinter {
  sha256(bytes: Buffer): string {
    return createHash("sha256").update(bytes).digest("hex");
  }

  async audio(_videoId: string): Promise<AudioFingerprint> {
    return { algorithm: "chromaprint", fingerprint: "", durationSec: 0 };
  }
}

/** What should happen to a video that matches a rights-holder work. */
export type CopyrightPolicy = "Block" | "Monetize" | "Track";

/** A match against the rights-holder registry. */
export interface RightsMatch {
  /** Prisma `User.id` of the claimant (rights holder) account. */
  claimantId: string;
  policy: CopyrightPolicy;
  workTitle?: string;
  workType?: string;
  proofUrl?: string;
  matchedBy: "sha256" | "audio";
}

export interface RightsRegistry {
  /**
   * Look a fingerprint up in the rights-holder registry.
   *
   * @returns a match when the content belongs to a registered rightsholder,
   *          or `null` when it is original/unmatched.
   */
  lookup(input: { sha256?: string; audioFingerprint?: AudioFingerprint }): Promise<RightsMatch | null>;
}

/**
 * Stub rights-holder registry that never matches. Replace with a real
 * registry backed by a table/function of registered works (fingerprint ->
 * claimant + policy). `claimantId` must resolve to an existing `User` that
 * holds the `COPYRIGHT_AGENT` (or equivalent) role.
 */
export class StubRightsRegistry implements RightsRegistry {
  async lookup(_input: { sha256?: string; audioFingerprint?: AudioFingerprint }): Promise<RightsMatch | null> {
    return null;
  }
}