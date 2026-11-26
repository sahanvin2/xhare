/**
 * Pluggable safety classifiers for automated first-pass content moderation.
 *
 * Each interface ships with a `Stub*` implementation that always returns
 * "safe", so the moderation pipeline runs end-to-end without a model runtime.
 * Swap in real implementations behind the same interfaces — e.g. AWS
 * Rekognition, Google Cloud Vision, Cloudflare Moderation, Hive, Sightengine,
 * or a self-hosted ONNX model — by constructing a new `DefaultModerationClassifier`
 * with the concrete classifiers.
 */

/** Result of a single classifier check. */
export interface ClassifierVerdict {
  safe: boolean;
  /**
   * Stable category id, mapped to a Prisma `ReportCategory` by the moderation
   * processor. Child safety (`MINOR_SAFETY`) always takes precedence.
   */
  category?: "MINOR_SAFETY" | "NUDITY" | "VIOLENCE" | "SPAM" | "COPYRIGHT";
  /** Confidence in the verdict, in the range 0..1. */
  confidence: number;
  /** Optional human-readable explanation. */
  reason?: string;
}

export interface NudityClassifier {
  classify(videoId: string): Promise<ClassifierVerdict>;
}

export interface ViolenceClassifier {
  classify(videoId: string): Promise<ClassifierVerdict>;
}

export interface CsamHashMatcher {
  match(videoId: string): Promise<ClassifierVerdict>;
}

export interface SpamClassifier {
  classify(videoId: string): Promise<ClassifierVerdict>;
}

/**
 * Stub nudity classifier. Returns "safe" and never flags content.
 *
 * Replace with a real detector (e.g. an adult-content image classifier run
 * over sampled frames) and return `{ safe: false, category: "NUDITY",
 * confidence, reason }` when explicit content is detected.
 */
export class StubNudityClassifier implements NudityClassifier {
  async classify(_videoId: string): Promise<ClassifierVerdict> {
    return { safe: true, confidence: 0 };
  }
}

/**
 * Stub violence classifier. Returns "safe".
 *
 * Replace with a gore/violence model run over sampled frames.
 */
export class StubViolenceClassifier implements ViolenceClassifier {
  async classify(_videoId: string): Promise<ClassifierVerdict> {
    return { safe: true, confidence: 0 };
  }
}

/**
 * Stub CSAM hash matcher. Returns "safe".
 *
 * In production this MUST be a perceptual hash match against a maintained
 * CSAM hash list (e.g. PhotoDNA or MD5/SHA1 hash sets from NCMEC/IWF). On any
 * match, escalate immediately and file a report with NCMEC CyberTipline
 * (https://report.cybertip.org) and, where applicable, the IWF. Keep the
 * reporting hook synchronous to the moderation action so no hit is ever lost.
 */
export class StubCsamHashMatcher implements CsamHashMatcher {
  async match(_videoId: string): Promise<ClassifierVerdict> {
    return { safe: true, confidence: 0 };
  }
}

/**
 * Stub spam classifier. Returns "safe".
 *
 * Replace with text/keyword + posting-behaviour heuristics to catch comment
 * spam, engagement bait, and scam content.
 */
export class StubSpamClassifier implements SpamClassifier {
  async classify(_videoId: string): Promise<ClassifierVerdict> {
    return { safe: true, confidence: 0 };
  }
}

export interface ModerationClassifier {
  /** Run every check and return all non-safe verdicts. */
  run(videoId: string): Promise<ClassifierVerdict[]>;
}

/**
 * Composes the four pluggable classifiers, always running child-safety (CSAM)
 * first so it is never skipped by an earlier failure.
 */
export class DefaultModerationClassifier implements ModerationClassifier {
  constructor(
    private readonly nudity: NudityClassifier = new StubNudityClassifier(),
    private readonly violence: ViolenceClassifier = new StubViolenceClassifier(),
    private readonly csam: CsamHashMatcher = new StubCsamHashMatcher(),
    private readonly spam: SpamClassifier = new StubSpamClassifier(),
  ) {}

  async run(videoId: string): Promise<ClassifierVerdict[]> {
    const verdicts: ClassifierVerdict[] = [];

    const csam = await this.csam.match(videoId);
    if (!csam.safe) verdicts.push(csam);

    const nudity = await this.nudity.classify(videoId);
    if (!nudity.safe) verdicts.push(nudity);

    const violence = await this.violence.classify(videoId);
    if (!violence.safe) verdicts.push(violence);

    const spam = await this.spam.classify(videoId);
    if (!spam.safe) verdicts.push(spam);

    return verdicts;
  }
}