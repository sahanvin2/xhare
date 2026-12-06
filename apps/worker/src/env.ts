/**
 * Typed, lazily-read environment configuration for the worker.
 *
 * Values are resolved on access rather than at module load so that
 * `import "dotenv/config"` — the very first import in `src/index.ts` — has
 * populated `process.env` before anything here is read.
 */

function readString(name: string, fallback: string): string {
  const value = process.env[name];
  return value === undefined || value === "" ? fallback : value;
}

function readNumber(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function readBoolean(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const lower = raw.toLowerCase();
  return lower === "true" || lower === "1" || lower === "yes";
}

export const env = {
  get redisUrl() {
    return readString("REDIS_URL", "redis://localhost:6379");
  },
  get logLevel() {
    return readString("LOG_LEVEL", "info");
  },
  get nodeEnv() {
    return readString("NODE_ENV", "development");
  },

  // Bunny Stream & Bunny CDN configuration.
  get bunnyLibraryId() {
    return readString("BUNNY_STREAM_LIBRARY_ID", "");
  },
  get bunnyApiKey() {
    return readString("BUNNY_STREAM_API_KEY", "");
  },
  get bunnyCdnHostname() {
    return readString("BUNNY_STREAM_CDN_HOSTNAME", "");
  },
  get s3Endpoint() {
    return readString("S3_ENDPOINT", "https://video.bunnycdn.com");
  },
  get s3Region() {
    return readString("S3_REGION", "global");
  },
  get s3Bucket() {
    return readString("S3_BUCKET", "");
  },
  get s3AccessKeyId() {
    return readString("S3_ACCESS_KEY_ID", "");
  },
  get s3SecretAccessKey() {
    return readString("S3_SECRET_ACCESS_KEY", "");
  },
  get s3PublicUrl() {
    return readString("S3_PUBLIC_URL", "");
  },

  get minioEndpoint() {
    return readString("MINIO_ENDPOINT", "localhost");
  },
  get minioPort() {
    return readNumber("MINIO_PORT", 9000);
  },
  get minioUseSsl() {
    return readBoolean("MINIO_USE_SSL", false);
  },
  get minioAccessKey() {
    return readString("MINIO_ROOT_USER", "");
  },
  get minioSecretKey() {
    return readString("MINIO_ROOT_PASSWORD", "");
  },
  get minioBucket() {
    return readString("MINIO_BUCKET", "");
  },
  get minioPublicUrl() {
    return readString("MINIO_PUBLIC_URL", "");
  },

  // Media processing binaries.
  get ffmpegPath() {
    return readString("FFMPEG_PATH", "ffmpeg");
  },
  get ffprobePath() {
    return readString("FFPROBE_PATH", "ffprobe");
  },

  // Worker concurrency and behaviour.
  get transcodeConcurrency() {
    return readNumber("TRANSCODE_CONCURRENCY", 2);
  },
  get moderationConcurrency() {
    return readNumber("MODERATION_CONCURRENCY", 4);
  },
  get fingerprintConcurrency() {
    return readNumber("FINGERPRINT_CONCURRENCY", 4);
  },
  get notificationConcurrency() {
    return readNumber("NOTIFICATION_CONCURRENCY", 8);
  },
  get cleanupConcurrency() {
    return readNumber("CLEANUP_CONCURRENCY", 2);
  },
  get autoApprove() {
    return readBoolean("AUTO_APPROVE", false);
  },
  get draftTtlDays() {
    return readNumber("DRAFT_TTL_DAYS", 7);
  },
  get watchEventTtlDays() {
    return readNumber("WATCH_EVENT_TTL_DAYS", 30);
  },

  // Web push (VAPID) — consumed by a real WebPushProvider implementation.
  get vapidPublicKey() {
    return readString("VAPID_PUBLIC_KEY", "");
  },
  get vapidPrivateKey() {
    return readString("VAPID_PRIVATE_KEY", "");
  },
  get vapidSubject() {
    return readString("VAPID_SUBJECT", "mailto:noreply@xhare.cc");
  },

  // OpenRouter AI Transcription + Sinhala Translation + Dubbing (single key).
  get openrouterApiKey() {
    return readString("OPENROUTER_API_KEY", "").trim();
  },
  get aiDubbingEnabled() {
    return readBoolean("AI_DUBBING_ENABLED", Boolean(readString("OPENROUTER_API_KEY", "").trim()));
  },
  get aiDubbingSttModel() {
    return readString(
      "AI_DUBBING_STT_MODEL",
      readString("STT_MODEL", "nvidia/nemotron-3.5-asr-streaming-multilingual-0.6b"),
    );
  },
  get aiDubbingTranslateModel() {
    return readString(
      "AI_DUBBING_TRANSLATE_MODEL",
      readString("TRANSLATE_MODEL", "google/gemini-3.1-flash-lite"),
    );
  },
  get aiDubbingTranslateTier() {
    return readString("AI_DUBBING_TRANSLATE_TIER", readString("TRANSLATE_SERVICE_TIER", "flex"));
  },
  get aiDubbingTtsModel() {
    return readString("AI_DUBBING_TTS_MODEL", readString("TTS_MODEL", "qwen/qwen-audio-3.1-tts-flash"));
  },
  get aiDubbingTtsVoice() {
    return readString(
      "AI_DUBBING_TTS_VOICE",
      readString("TTS_VOICE", "qwen-audio-3.1-tts-flash-aruna_si"),
    );
  },
  get aiDubbingTtsProvider() {
    return readString("AI_DUBBING_TTS_PROVIDER", readString("TTS_PROVIDER", "alibaba"));
  },
  get aiDubbingTtsFallbacks(): string[] {
    const raw = readString(
      "AI_DUBBING_TTS_FALLBACKS",
      readString("TTS_FALLBACK_MODELS", "fish-audio/s3-pro:free"),
    );
    return raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  },
  get aiDubbingTtsRefAudio() {
    return readString("AI_DUBBING_TTS_REF_AUDIO", readString("TTS_REF_AUDIO", "")).trim();
  },
  get aiDubbingTtsRefText() {
    return readString(
      "AI_DUBBING_TTS_REF_TEXT",
      readString(
        "TTS_REF_TEXT",
        "අදටත් මේ පුරාණ නගරය ඉතා ශක්තිමත්ව පවතිනවා. දැන් ඒක කපලා ඇතුලේ තියෙන ඇට සහ මදය අයින් කරලා, පොත්තත් එක්කම සමාන ප්‍රමාණයේ කෑලිවලට කපාගන්න.",
      ),
    ).trim();
  },
  get aiDubbingFishSpeed() {
    return readNumber("AI_DUBBING_FISH_SPEED", readNumber("TTS_FISH_SPEED", 1.15));
  },
  get aiDubbingMaxF0Hz() {
    return readNumber("AI_DUBBING_MAX_F0_HZ", readNumber("TTS_MAX_F0_HZ", 178));
  },
  get aiDubbingMaxDurationSec() {
    return readNumber("AI_DUBBING_MAX_DURATION_SEC", 600);
  },
};