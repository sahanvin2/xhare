import { spawn } from "node:child_process";
import crypto from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { prisma } from "../db";
import { env } from "../env";
import { logger } from "../logger";
import type { StorageProvider } from "../providers/storage.provider";
import { probeMedia, runFfmpeg } from "./media";

export interface AutoDubVariantEntry {
  name: string;
  path: string;
  bandwidth: number;
  width: number;
  height: number;
}

export interface AutoDubInput {
  videoId: string;
  title: string;
  inputPath: string;
  outDir: string;
  workDir: string;
  hlsPrefix: string;
  durationMs: number;
  hasAudio: boolean;
  variantEntries: AutoDubVariantEntry[];
  storage: StorageProvider;
}

interface TranscriptSegment {
  id: number;
  start: number;
  end: number;
  en: string;
}

interface TranslatedSegment extends TranscriptSegment {
  si: string;
}

interface TranslationResult {
  isEnglishSpeech: boolean;
  genre: string;
  titleSi: string;
  serviceTier: string;
  costUsd: number;
  segments: TranslatedSegment[];
}

const OPENROUTER_BASE = "https://openrouter.ai/api/v1";

const GENRE_VOICE_INSTRUCTIONS: Record<string, string> = {
  history_documentary:
    "Speak as an experienced 55-year-old Sri Lankan male historical documentary storyteller. " +
    "Warm medium-low baritone, calm authoritative tone, moderate steady pace, natural conversational " +
    "Sinhala emphasis. Avoid overly dramatic newsreader cadence or robotic delivery.",
  science_tech:
    "Speak as a calm, intelligent Sri Lankan male science and engineering documentary narrator. " +
    "Clear, crisp Sinhala pronunciation, warm curious tone, steady comfortable pace.",
  cooking_craft:
    "Speak as a warm, friendly Sri Lankan male narrator explaining traditional crafts and food. " +
    "Relaxed natural everyday spoken Sinhala tone, clear articulation, smooth pacing.",
  travel_nature:
    "Speak as a relaxed, warm Sri Lankan male travel and nature documentary storyteller. " +
    "Rich calm voice, pleasant smooth cadence, natural pauses.",
  entertainment_comedy:
    "Speak as an engaging, expressive Sri Lankan male storyteller. Natural energetic everyday " +
    "Sinhala flow, friendly conversational tone, clear pacing.",
};

// Detect accidental Cyrillic / Devanagari / CJK corruption inside Sinhala text.
const BAD_SCRIPT_RE = /[\u0400-\u04FF\u0900-\u097F\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]/g;
const SINHALA_CHAR_RE = /[\u0D80-\u0DFF]/;

interface LoadedVoiceProfile {
  id: string;
  dataUrl: string;
  text: string;
  targetF0: number;
  minF0: number;
  maxF0: number;
}

const VOICE_CAST_META: Array<{
  id: string;
  file: string;
  targetF0: number;
  minF0: number;
  maxF0: number;
  defaultText: string;
}> = [
  {
    id: "aruna",
    file: "aruna_male_si.mp3",
    targetF0: 136,
    minF0: 78,
    maxF0: 176,
    defaultText:
      "අදටත් මේ පුරාණ නගරය ඉතා ශක්තිමත්ව පවතිනවා. දැන් ඒක කපලා ඇතුලේ තියෙන ඇට සහ මදය අයින් කරලා, පොත්තත් එක්කම සමාන ප්‍රමාණයේ කෑලිවලට කපාගන්න.",
  },
  {
    id: "kavindu",
    file: "kavindu_male_si.mp3",
    targetF0: 164,
    minF0: 112,
    maxF0: 198,
    defaultText:
      "නවීන විද්‍යාව සහ ඉංජිනේරු තාක්ෂණය භාවිතයෙන් අද ලෝකයේ විශ්මිත නිර්මාණ බොහොමයක් ඉදි වෙනවා. ඒ හැම දෙයක් පිටුපසම තියෙන්නේ සරල ඒත් හරිම දක්ෂ සැලසුමක්.",
  },
  {
    id: "nimali",
    file: "nimali_female_si.mp3",
    targetF0: 252,
    minF0: 188,
    maxF0: 318,
    defaultText:
      "හොඳට පැහුණු පුහුල් ගෙඩියක් ලුණු වතුරට දාලා, පිට පොත්තේ තියෙන ඉටි සහ සියුම් බූව හොඳට සෝදලා අරින්න.",
  },
];

// Shared process-level cooldowns so free-tier RPM limits are respected and Qwen 3.1
// automatically activates within 15 minutes once OpenRouter balance is topped up.
let qwen402CooldownUntilMs = 0;
let lastFreeTtsCallMs = 0;
let cachedVoiceCast: Map<string, LoadedVoiceProfile> | null = null;

async function loadVoiceCast(): Promise<Map<string, LoadedVoiceProfile>> {
  if (cachedVoiceCast) return cachedVoiceCast;
  const cast = new Map<string, LoadedVoiceProfile>();
  const assetDirs = [
    path.resolve(__dirname, "..", "..", "assets"),
    path.resolve(process.cwd(), "assets"),
  ];
  for (const meta of VOICE_CAST_META) {
    for (const dir of assetDirs) {
      const fp = path.join(dir, meta.file);
      try {
        const bytes = await fs.readFile(fp);
        if (bytes.length < 4000) continue;
        let text = meta.defaultText;
        try {
          const t = (await fs.readFile(fp.replace(/\.mp3$/i, ".txt"), "utf8")).trim();
          if (t) text = t;
        } catch {}
        cast.set(meta.id, {
          id: meta.id,
          dataUrl: `data:audio/mpeg;base64,${bytes.toString("base64")}`,
          text,
          targetF0: meta.targetF0,
          minF0: meta.minF0,
          maxF0: meta.maxF0,
        });
        break;
      } catch {}
    }
  }
  if (cast.size === 0 && env.aiDubbingTtsRefAudio) {
    try {
      const bytes = await fs.readFile(env.aiDubbingTtsRefAudio);
      if (bytes.length >= 2000) {
        cast.set("aruna", {
          id: "aruna",
          dataUrl: `data:audio/mpeg;base64,${bytes.toString("base64")}`,
          text: env.aiDubbingTtsRefText,
          targetF0: 136,
          minF0: 78,
          maxF0: env.aiDubbingMaxF0Hz,
        });
      }
    } catch {}
  }
  logger.info({ voices: Array.from(cast.keys()) }, "ai-dubbing: loaded curated Sinhala voice cast");
  cachedVoiceCast = cast;
  return cast;
}

function pickVoiceProfile(
  videoId: string,
  genre: string,
  cast: Map<string, LoadedVoiceProfile>,
): LoadedVoiceProfile | null {
  const keys = Array.from(cast.keys()).sort();
  if (keys.length === 0) return null;
  const hashHex = crypto.createHash("sha1").update(videoId, "utf8").digest("hex").slice(0, 8);
  const bucket = parseInt(hashHex, 16) % 20;
  let want: string;
  if (genre === "cooking_craft") {
    want = bucket < 15 ? "nimali" : bucket < 18 ? "aruna" : "kavindu";
  } else if (genre === "science_tech" || genre === "entertainment_comedy") {
    want = bucket < 13 ? "kavindu" : bucket < 17 ? "aruna" : "nimali";
  } else if (genre === "travel_nature") {
    want = bucket < 8 ? "aruna" : bucket < 15 ? "nimali" : "kavindu";
  } else {
    want = bucket < 10 ? "aruna" : bucket < 16 ? "kavindu" : "nimali";
  }
  return cast.get(want) ?? cast.get(keys[bucket % keys.length]) ?? null;
}

/** Fast autocorrelation median F0 estimator (Hz) to prevent random female/child voice drift. */
async function estimateMedianF0Hz(audioPath: string): Promise<number> {
  const pcm = await new Promise<Buffer>((resolve) => {
    const child = spawn(
      env.ffmpegPath,
      ["-v", "error", "-i", audioPath, "-ac", "1", "-ar", "8000", "-t", "5", "-f", "s16le", "-"],
      { shell: false, windowsHide: true },
    );
    const chunks: Buffer[] = [];
    child.stdout?.on("data", (c: Buffer) => chunks.push(c));
    child.on("error", () => resolve(Buffer.alloc(0)));
    child.on("close", (code) => resolve(code === 0 ? Buffer.concat(chunks) : Buffer.alloc(0)));
  });
  const n = Math.floor(pcm.length / 2);
  if (n < 500) return 0;
  const win = 400;
  const f0s: number[] = [];
  for (let st = 0; st <= n - win; st += 400) {
    let energy = 0;
    for (let i = 0; i < win; i += 1) {
      const s = pcm.readInt16LE((st + i) * 2);
      energy += s * s;
    }
    if (energy / win < 200_000) continue;
    let bestLag = 0;
    let bestVal = -1;
    for (let lag = 28; lag < 118; lag += 1) {
      let c = 0;
      for (let i = 0; i < win - lag; i += 1) {
        c += pcm.readInt16LE((st + i) * 2) * pcm.readInt16LE((st + i + lag) * 2);
      }
      if (c > bestVal) {
        bestVal = c;
        bestLag = lag;
      }
    }
    if (bestLag > 0) f0s.push(8000 / bestLag);
  }
  if (f0s.length === 0) return 0;
  f0s.sort((a, b) => a - b);
  return Math.round(f0s[Math.floor(f0s.length / 2)] * 10) / 10;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function deterministicAssetId(videoId: string, assetType: string): string {
  const hash = crypto.createHash("sha1").update(`${videoId}:${assetType}`, "utf8").digest("hex");
  return `xast_${hash.slice(0, 16)}`;
}

function formatVttTs(seconds: number): string {
  let ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3_600_000);
  ms %= 3_600_000;
  const m = Math.floor(ms / 60_000);
  ms %= 60_000;
  const s = Math.floor(ms / 1000);
  ms %= 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(ms).padStart(3, "0")}`;
}

function buildVtt(segments: TranslatedSegment[], field: "en" | "si"): string {
  const lines = ["WEBVTT", ""];
  let idx = 1;
  for (const seg of segments) {
    const text = seg[field].trim();
    if (!text) continue;
    const start = seg.start;
    const end = Math.max(start + 0.4, seg.end);
    lines.push(String(idx));
    lines.push(`${formatVttTs(start)} --> ${formatVttTs(end)}`);
    lines.push(text);
    lines.push("");
    idx += 1;
  }
  return lines.join("\n");
}

async function openrouterPost(
  apiKey: string,
  endpoint: string,
  payload: unknown,
  timeoutMs = 120_000,
): Promise<{ status: number; contentType: string; body: Buffer }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (typeof timer.unref === "function") timer.unref();

  try {
    const resp = await fetch(`${OPENROUTER_BASE}${endpoint}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://xhare.cc",
        "X-Title": "XHARE AI Dubbing",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const arr = await resp.arrayBuffer();
    return {
      status: resp.status,
      contentType: resp.headers.get("content-type") ?? "",
      body: Buffer.from(arr),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function probeDurationSec(filePath: string): Promise<number> {
  const p = await probeMedia(filePath);
  return Math.max(0, p.durationMs / 1000);
}

async function transcribeNemotron(
  apiKey: string,
  mp3Path: string,
  totalDurSec: number,
  tmpDir: string,
): Promise<{ segments: TranscriptSegment[]; costUsd: number }> {
  const model = env.aiDubbingSttModel;
  const chunkLen = 240;
  const allSegments: TranscriptSegment[] = [];
  let totalCost = 0;

  let offset = 0;
  let chunkIdx = 0;
  while (offset < totalDurSec - 0.2) {
    let chunkPath = mp3Path;
    let thisDur = totalDurSec;

    if (totalDurSec > chunkLen + 5) {
      chunkPath = path.join(tmpDir, `stt_chunk_${chunkIdx}.mp3`);
      await runFfmpeg([
        "-y",
        "-v",
        "error",
        "-ss",
        offset.toFixed(3),
        "-t",
        chunkLen.toFixed(3),
        "-i",
        mp3Path,
        "-c",
        "copy",
        chunkPath,
      ]);
      thisDur = await probeDurationSec(chunkPath);
    }

    if (thisDur < 0.3) break;

    const rawBytes = await fs.readFile(chunkPath);
    const payload = {
      model,
      language: "en",
      input_audio: { data: rawBytes.toString("base64"), format: "mp3" },
      response_format: "verbose_json",
      timestamp_granularities: ["word", "segment"],
    };

    const res = await openrouterPost(apiKey, "/audio/transcriptions", payload, 120_000);
    if (res.status !== 200) {
      throw new Error(`STT failed (HTTP ${res.status}): ${res.body.toString("utf8").slice(0, 280)}`);
    }

    const data = JSON.parse(res.body.toString("utf8")) as {
      text?: string;
      usage?: { cost?: number };
      segments?: Array<{ start?: number; end?: number; text?: string }>;
    };

    totalCost += Number(data.usage?.cost ?? thisDur * 0.000003);

    const rawSegs = data.segments ?? [];
    if (rawSegs.length > 0) {
      for (const s of rawSegs) {
        const clean = String(s.text ?? "")
          .replace(/<\|[^|]+\|>/g, "")
          .trim();
        if (!clean) continue;
        const st = offset + Number(s.start ?? 0);
        const en = offset + Number(s.end ?? st + 1);
        allSegments.push({
          id: allSegments.length,
          start: Number(st.toFixed(3)),
          end: Number(en.toFixed(3)),
          en: clean,
        });
      }
    } else if (data.text) {
      const clean = String(data.text)
        .replace(/<\|[^|]+\|>/g, "")
        .trim();
      if (clean) {
        allSegments.push({
          id: allSegments.length,
          start: Number(offset.toFixed(3)),
          end: Number((offset + thisDur).toFixed(3)),
          en: clean,
        });
      }
    }

    offset += chunkLen;
    chunkIdx += 1;
  }

  // Merge tiny adjacent fragments into smooth natural narrator phrases (3s..10s target).
  const merged: TranscriptSegment[] = [];
  for (const seg of allSegments) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      seg.start - prev.end <= 0.45 &&
      seg.end - prev.start <= 9.5 &&
      (prev.end - prev.start < 2.8 || !/[.!?]$/.test(prev.en.trimEnd()))
    ) {
      prev.end = seg.end;
      prev.en = `${prev.en.trimEnd()} ${seg.en.trimStart()}`.trim();
    } else {
      merged.push({ id: merged.length, start: seg.start, end: seg.end, en: seg.en });
    }
  }

  for (let i = 0; i < merged.length; i += 1) {
    merged[i].id = i;
  }

  return { segments: merged, costUsd: totalCost };
}

async function translateToSinhala(
  apiKey: string,
  title: string,
  segments: TranscriptSegment[],
): Promise<TranslationResult> {
  const model = env.aiDubbingTranslateModel;
  const preferredTier = env.aiDubbingTranslateTier;
  const sysPrompt =
    "You are an expert native Sri Lankan Sinhala documentary narrator and scriptwriter. " +
    "You receive a full timestamped English video transcript produced by an English ASR model and must:\n" +
    "1. Decide if the transcript is genuine spoken English speech (`is_english_speech`: true/false). " +
    "Set `is_english_speech` to FALSE if the transcript looks like phonetic gibberish from Sinhala/Tamil/Hindi/other non-English speech forced through an English recognizer, pure music lyrics, or already Sinhala.\n" +
    "2. Pick the best `genre` from: history_documentary, science_tech, cooking_craft, travel_nature, entertainment_comedy.\n" +
    "3. Translate EVERY segment into natural, fluent, everyday SPOKEN Sri Lankan Sinhala (කතා කරන සිංහල — " +
    "use natural endings like කරනවා/වෙනවා/හදලා තියෙන්නේ/කළා/ගන්න, NEVER stiff literary passive like කරනු ලැබේ!).\n" +
    "4. Write strictly in clean Sinhala Unicode script (සිංහල අකුරු) plus normal punctuation and Arabic digits if needed. " +
    "Transliterate foreign proper nouns cleanly into Sinhala (e.g. China -> චීනය, Rome -> රෝමය). " +
    "NEVER output Cyrillic, Hindi/Devanagari, Chinese, or untranslated English sentences!\n" +
    "5. Use accurate Sri Lankan terms (vegetable/fruit skin=පොත්ත not හම, fuzz=බූව not හිසකෙස්, winter melon=අළු පුහුල්).\n" +
    "6. Match the speaking duration (`sec` and `max_si_words` fields): write punchy, tight voice-over Sinhala " +
    "within `max_si_words` words so every line fits comfortably inside `sec` seconds without rushing or clipping.\n" +
    "7. Keep the exact same `id` count and order as input. Also provide a short natural Sinhala title in `title_si`.\n" +
    "Return STRICT JSON ONLY:\n" +
    '{"is_english_speech": true, "genre": "history_documentary", "title_si": "...", "segments": [{"id": 0, "si": "..."}]}';

  const userPayload = {
    title,
    segments: segments.map((s) => {
      const sec = Math.max(0.5, s.end - s.start);
      return {
        id: s.id,
        sec: Number(sec.toFixed(1)),
        max_si_words: Math.max(3, Math.round(Math.max(1.0, sec) * 2.0)),
        en: s.en,
      };
    }),
  };

  const tiers = preferredTier ? [preferredTier, ""] : [""];
  let totalCost = 0;
  let lastErr = "";

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const tier = tiers[Math.min(attempt, tiers.length - 1)];
    const reqBody: Record<string, unknown> = {
      model,
      temperature: attempt === 0 ? 0.25 : 0.1,
      messages: [
        { role: "system", content: sysPrompt },
        { role: "user", content: JSON.stringify(userPayload) },
      ],
      response_format: { type: "json_object" },
    };
    if (tier) reqBody.service_tier = tier;

    const res = await openrouterPost(apiKey, "/chat/completions", reqBody, 120_000);
    if (res.status !== 200) {
      lastErr = `HTTP ${res.status}: ${res.body.toString("utf8").slice(0, 260)}`;
      continue;
    }

    const resp = JSON.parse(res.body.toString("utf8")) as {
      service_tier?: string;
      usage?: { cost?: number };
      choices?: Array<{ message?: { content?: string } }>;
    };
    totalCost += Number(resp.usage?.cost ?? 0);

    const rawContent = (resp.choices?.[0]?.message?.content ?? "")
      .trim()
      .replace(/^```(?:json)?\s*|\s*```$/g, "");

    let parsed: {
      is_english_speech?: boolean;
      genre?: string;
      title_si?: string;
      segments?: Array<{ id?: number; si?: string }>;
    };
    try {
      parsed = JSON.parse(rawContent);
    } catch (err) {
      lastErr = `Bad JSON: ${err instanceof Error ? err.message : String(err)}`;
      continue;
    }

    const siById = new Map<number, string>();
    for (const item of parsed.segments ?? []) {
      if (typeof item.id === "number") {
        siById.set(item.id, String(item.si ?? "").trim());
      }
    }

    let badScriptFound = false;
    const mergedSegs: TranslatedSegment[] = segments.map((s) => {
      let si = siById.get(s.id) ?? "";
      BAD_SCRIPT_RE.lastIndex = 0;
      if (BAD_SCRIPT_RE.test(si)) {
        badScriptFound = true;
        BAD_SCRIPT_RE.lastIndex = 0;
        si = si.replace(BAD_SCRIPT_RE, "").trim();
      }
      return { ...s, si };
    });

    if (badScriptFound && attempt === 0) {
      lastErr = "Detected stray foreign script in Sinhala translation; retrying cleanly";
      continue;
    }

    return {
      isEnglishSpeech: parsed.is_english_speech !== false,
      genre: String(parsed.genre ?? "history_documentary"),
      titleSi: String(parsed.title_si ?? title).trim(),
      serviceTier: String(resp.service_tier ?? (tier || "standard")),
      costUsd: totalCost,
      segments: mergedSegs,
    };
  }

  throw new Error(`Translation failed after retries: ${lastErr}`);
}

async function synthesizeSegment(
  apiKey: string,
  text: string,
  instructions: string,
  outMp3: string,
  speedHint?: number,
  voiceProfile?: LoadedVoiceProfile | null,
): Promise<{ model: string; f0Hz: number }> {
  const primary = env.aiDubbingTtsModel;
  const voice = env.aiDubbingTtsVoice;
  const provider = env.aiDubbingTtsProvider;
  const fallbacks = env.aiDubbingTtsFallbacks;
  const baseSpeed = Math.max(0.85, Math.min(1.3, speedHint ?? env.aiDubbingFishSpeed));
  const minF0 = voiceProfile?.minF0 ?? 0;
  const maxF0 = voiceProfile?.maxF0 ?? env.aiDubbingMaxF0Hz;
  const targetF0 = voiceProfile?.targetF0 ?? 136;

  const candidates: string[] = [];
  if (Date.now() >= qwen402CooldownUntilMs) {
    candidates.push(primary);
  }
  candidates.push(...fallbacks);

  let lastErr = "";
  for (const model of candidates) {
    const isFree = model.endsWith(":free");
    const isFish = model.startsWith("fish-audio/");
    const maxVoiceTries = isFish && voiceProfile && maxF0 > 0 ? 3 : 1;
    let bestBody: Buffer | null = null;
    let bestF0 = 999;

    for (let voiceTry = 0; voiceTry < maxVoiceTries; voiceTry += 1) {
      let gotAudio = false;
      for (let retry = 0; retry < 3; retry += 1) {
        if (isFree) {
          // Respect OpenRouter 20 req/min free-tier pacing smoothly.
          const waitMs = 3150 - (Date.now() - lastFreeTtsCallMs);
          if (waitMs > 0) await sleep(waitMs);
          lastFreeTtsCallMs = Date.now();
        }

        const payload: Record<string, unknown> = model.startsWith("qwen/")
          ? {
              model,
              voice,
              input: text,
              response_format: "mp3",
              ...(instructions && model.includes("3.1") ? { instructions } : {}),
              ...(provider ? { provider: { only: [provider] } } : {}),
            }
          : {
              model,
              input: text,
              response_format: "mp3",
              speed: Number(baseSpeed.toFixed(2)),
              ...(isFish && voiceProfile
                ? {
                    input_references: [
                      {
                        type: "input_audio",
                        input_audio: { data: voiceProfile.dataUrl, format: "mp3" },
                        ...(voiceProfile.text ? { text: voiceProfile.text } : {}),
                      },
                    ],
                  }
                : {}),
            };

        const res = await openrouterPost(apiKey, "/audio/speech", payload, 90_000);
        if (res.status === 200 && !res.contentType.toLowerCase().includes("json") && res.body.length > 1000) {
          const tmpPath = `${outMp3}.tmp.mp3`;
          await fs.writeFile(tmpPath, res.body);
          const f0 = await estimateMedianF0Hz(tmpPath);
          await fs.unlink(tmpPath).catch(() => undefined);
          gotAudio = true;

          if (!bestBody || (f0 > 0 && Math.abs(f0 - targetF0) < Math.abs(bestF0 - targetF0))) {
            bestBody = res.body;
            bestF0 = f0;
          }

          const inBand = f0 === 0 || (f0 >= minF0 && f0 <= maxF0);
          if (!isFree || inBand || voiceTry === maxVoiceTries - 1) {
            await fs.writeFile(outMp3, bestBody);
            return { model, f0Hz: bestF0 };
          }
          break;
        }

        const errSnippet = res.body.toString("utf8").slice(0, 240);
        lastErr = `${model} HTTP ${res.status}: ${errSnippet}`;

        if (res.status === 402 && model === primary) {
          qwen402CooldownUntilMs = Date.now() + 15 * 60 * 1000;
          logger.info(
            { primary, fallback: fallbacks[0] ?? "none", voiceId: voiceProfile?.id ?? "none" },
            "ai-dubbing: primary TTS returned HTTP 402 (wallet reserve too low) — cooling down 15m and falling back",
          );
          break;
        }
        if (res.status === 429) {
          await sleep(5000 * (retry + 1));
          continue;
        }
        if (res.status >= 500) {
          await sleep(2000 * (retry + 1));
          continue;
        }
        break;
      }
      if (!gotAudio) break;
    }

    if (bestBody) {
      await fs.writeFile(outMp3, bestBody);
      return { model, f0Hz: bestF0 };
    }
  }

  throw new Error(`All TTS providers failed: ${lastErr}`);
}

async function mixWavBatch(
  items: Array<{ wav: string; delayMs: number }>,
  outWav: string,
  baseDurSec: number,
): Promise<void> {
  const args: string[] = [
    "-y",
    "-v",
    "error",
    "-f",
    "lavfi",
    "-t",
    baseDurSec.toFixed(3),
    "-i",
    "anullsrc=r=48000:cl=mono",
  ];
  for (const item of items) {
    args.push("-i", item.wav);
  }
  const filters: string[] = [];
  const labels: string[] = ["[0:a]"];
  items.forEach((item, i) => {
    const idx = i + 1;
    const lbl = `[a${idx}]`;
    if (item.delayMs > 0) {
      filters.push(`[${idx}:a]adelay=${item.delayMs}|${item.delayMs},apad=whole_dur=${baseDurSec.toFixed(3)}${lbl}`);
    } else {
      filters.push(`[${idx}:a]apad=whole_dur=${baseDurSec.toFixed(3)}${lbl}`);
    }
    labels.push(lbl);
  });
  filters.push(
    `${labels.join("")}amix=inputs=${labels.length}:duration=first:normalize=0,alimiter=limit=0.95[out]`,
  );
  args.push(
    "-filter_complex",
    filters.join(";"),
    "-map",
    "[out]",
    "-t",
    baseDurSec.toFixed(3),
    "-ac",
    "1",
    "-ar",
    "48000",
    "-c:a",
    "pcm_s16le",
    outWav,
  );
  await runFfmpeg(args);
}

async function buildSyncedSinhalaAudio(
  segments: TranslatedSegment[],
  ttsDir: string,
  videoDurationSec: number,
  syncDir: string,
  outM4a: string,
  sourceMediaPath?: string,
): Promise<{ placed: number; tempoAdjusted: number; bgmPreserved: boolean }> {
  await fs.mkdir(syncDir, { recursive: true });
  const placed: Array<{ wav: string; delayMs: number }> = [];
  let tempoAdjusted = 0;

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    const mp3 = path.join(ttsDir, `seg_${String(seg.id).padStart(4, "0")}.mp3`);
    try {
      const st = await fs.stat(mp3);
      if (st.size < 1000) continue;
    } catch {
      continue;
    }

    const rawDur = await probeDurationSec(mp3);
    if (rawDur <= 0.05) continue;

    // Trim leading/trailing dead silence so lines start tight & waste zero time.
    const trimmedWav = path.join(syncDir, `t_${String(i).padStart(4, "0")}.wav`);
    await runFfmpeg([
      "-y",
      "-v",
      "error",
      "-i",
      mp3,
      "-ac",
      "1",
      "-ar",
      "48000",
      "-af",
      "silenceremove=start_periods=1:start_silence=0.03:start_threshold=-40dB,areverse,silenceremove=start_periods=1:start_silence=0.03:start_threshold=-40dB,areverse",
      "-c:a",
      "pcm_s16le",
      trimmedWav,
    ]);
    const trimDur = await probeDurationSec(trimmedWav);
    const srcClip = trimDur > 0.15 ? trimmedWav : mp3;
    const effDur = trimDur > 0.15 ? trimDur : rawDur;

    const startS = seg.start;
    const slot =
      i + 1 < segments.length
        ? Math.max(0.8, segments[i + 1].start - startS - 0.05)
        : Math.max(0.8, videoDurationSec - startS);

    let tempo = 1.0;
    if (effDur > slot) {
      tempo = Math.min(1.42, effDur / slot);
      if (tempo > 1.02) tempoAdjusted += 1;
    }

    const wav = path.join(syncDir, `p_${String(i).padStart(4, "0")}.wav`);
    const clipFilters = ["aresample=48000"];
    if (tempo > 1.02) clipFilters.push(`atempo=${tempo.toFixed(4)}`);
    const trimArgs: string[] = [];
    if (effDur / tempo > slot + 0.08) {
      trimArgs.push("-t", slot.toFixed(3));
      const fadeStart = Math.max(0, slot - 0.04);
      clipFilters.push(`afade=t=out:st=${fadeStart.toFixed(3)}:d=0.04`);
    }
    await runFfmpeg([
      "-y",
      "-v",
      "error",
      "-i",
      srcClip,
      "-ac",
      "1",
      "-ar",
      "48000",
      "-af",
      clipFilters.join(","),
      ...trimArgs,
      "-c:a",
      "pcm_s16le",
      wav,
    ]);
    placed.push({ wav, delayMs: Math.max(0, Math.round(startS * 1000)) });
  }

  if (placed.length === 0) {
    throw new Error("No synthesized TTS segments available to mix");
  }

  const finalWav = path.join(syncDir, "final_si.wav");
  if (placed.length <= 24) {
    await mixWavBatch(placed, finalWav, videoDurationSec);
  } else {
    const stems: Array<{ wav: string; delayMs: number }> = [];
    for (let bi = 0; bi < placed.length; bi += 24) {
      const stem = path.join(syncDir, `stem_${bi}.wav`);
      await mixWavBatch(placed.slice(bi, bi + 24), stem, videoDurationSec);
      stems.push({ wav: stem, delayMs: 0 });
    }
    await mixWavBatch(stems, finalWav, videoDurationSec);
  }

  let bgmPreserved = false;
  if (sourceMediaPath) {
    try {
      // Lightweight VPS-friendly stereo background music / SFX preservation:
      // attenuate center-panned English speech & speech frequencies, then duck under Sinhala voice!
      const voiceNorm = path.join(syncDir, "voice_norm.wav");
      await runFfmpeg([
        "-y", "-v", "error",
        "-i", finalWav,
        "-t", videoDurationSec.toFixed(3),
        "-af", "loudnorm=I=-15.5:TP=-1.5:LRA=11",
        "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le",
        voiceNorm,
      ]);
      const durStr = videoDurationSec.toFixed(3);
      const fc =
        `[0:a]aresample=48000,aformat=channel_layouts=stereo,` +
        `stereotools=mlev=0.18:slev=1.15,` +
        `equalizer=f=1800:t=q:w=1.1:g=-9,equalizer=f=3200:t=q:w=1.2:g=-7,` +
        `apad=whole_dur=${durStr},volume=0.34[bgm];` +
        `[1:a]aresample=48000,aformat=channel_layouts=stereo,apad=whole_dur=${durStr},asplit=2[vox][sc];` +
        `[bgm][sc]sidechaincompress=threshold=0.015:ratio=5:attack=15:release=260:makeup=1[bgm_duck];` +
        `[bgm_duck][vox]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[out]`;
      await runFfmpeg([
        "-y", "-v", "error",
        "-i", sourceMediaPath,
        "-i", voiceNorm,
        "-filter_complex", fc,
        "-map", "[out]",
        "-t", durStr,
        "-c:a", "aac", "-b:a", "96k", "-ar", "48000", "-ac", "2",
        outM4a,
      ]);
      bgmPreserved = true;
    } catch {
      bgmPreserved = false;
    }
  }

  if (!bgmPreserved) {
    await runFfmpeg([
      "-y", "-v", "error",
      "-i", finalWav,
      "-t", videoDurationSec.toFixed(3),
      "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
      "-c:a", "aac", "-b:a", "64k", "-ar", "48000", "-ac", "1",
      outM4a,
    ]);
  }

  return { placed: placed.length, tempoAdjusted, bgmPreserved };
}

async function packageAudioHlsFmp4(srcAudio: string, outDir: string): Promise<void> {
  await fs.mkdir(outDir, { recursive: true });
  const absOut = path.resolve(outDir);
  await runFfmpeg(
    [
      "-y",
      "-v",
      "error",
      "-i",
      path.resolve(srcAudio),
      "-vn",
      "-c:a",
      "copy",
      "-f",
      "hls",
      "-hls_time",
      "4",
      "-hls_playlist_type",
      "vod",
      "-hls_segment_type",
      "fmp4",
      "-hls_fmp4_init_filename",
      "init.mp4",
      "-hls_segment_filename",
      "seg_%05d.m4s",
      "playlist.m3u8",
    ],
    absOut,
  );
  await fs.access(path.join(absOut, "init.mp4"));
}

async function saveSubtitleAssets(
  videoId: string,
  enVtt: string,
  siVtt: string,
  dubDir: string,
  storage: StorageProvider,
): Promise<void> {
  const entries = [
    {
      lang: "si",
      label: "සිංහල (AI)",
      originalFilename: "sinhala-ai.vtt",
      key: `subtitles/${videoId}/si-ai.vtt`,
      content: siVtt,
    },
    {
      lang: "en",
      label: "English (AI)",
      originalFilename: "english-ai.vtt",
      key: `subtitles/${videoId}/en-ai.vtt`,
      content: enVtt,
    },
  ];

  for (const entry of entries) {
    const localFile = path.join(dubDir, `${entry.lang}-ai.vtt`);
    const buf = Buffer.from(entry.content, "utf8");
    await fs.writeFile(localFile, buf);
    await storage.uploadFile(entry.key, localFile, "text/vtt; charset=utf-8");

    const meta = JSON.stringify({
      lang: entry.lang,
      label: entry.label,
      uploaderName: "Xhare AI",
      originalFilename: entry.originalFilename,
    });
    const id = deterministicAssetId(videoId, `subtitle_${entry.lang}_ai`);
    await prisma.videoAsset.upsert({
      where: { id },
      create: {
        id,
        videoId,
        type: "subtitle",
        key: entry.key,
        url: meta,
        sizeBytes: buf.byteLength,
      },
      update: {
        key: entry.key,
        url: meta,
        sizeBytes: buf.byteLength,
      },
    });
  }
}

/**
 * Best-effort automatic English transcription + Sinhala translation + EN/SI WebVTT subtitles +
 * dual-audio HLS v7 Sinhala voice-over dubbing for newly uploaded English videos.
 *
 * Runs AFTER normal multi-quality HLS is already live in R2 & Postgres, and inside caller's
 * non-blocking try/catch so a video upload can never fail due to AI quota or speech detection.
 */
export async function maybeAutoDubVideo(input: AutoDubInput): Promise<void> {
  const apiKey = env.openrouterApiKey;
  if (!apiKey || !env.aiDubbingEnabled) return;
  if (!input.hasAudio) return;

  const durationSec = input.durationMs / 1000;
  if (durationSec < 3 || durationSec > env.aiDubbingMaxDurationSec) {
    logger.debug(
      { videoId: input.videoId, durationSec, maxSec: env.aiDubbingMaxDurationSec },
      "ai-dubbing: skipped due to duration bounds",
    );
    return;
  }

  const startedAt = Date.now();
  const dubDir = path.join(input.workDir, "ai-dub");
  const ttsDir = path.join(dubDir, "tts");
  const syncDir = path.join(dubDir, "sync");
  const pkgDir = path.join(dubDir, "pkg");
  await fs.mkdir(ttsDir, { recursive: true });

  // 1) Extract 16kHz mono MP3 from original source file.
  const srcMp3 = path.join(dubDir, "source_16k.mp3");
  await runFfmpeg([
    "-y",
    "-v",
    "error",
    "-i",
    input.inputPath,
    "-vn",
    "-ac",
    "1",
    "-ar",
    "16000",
    "-c:a",
    "libmp3lame",
    "-b:a",
    "64k",
    srcMp3,
  ]);
  const actualDurSec = (await probeDurationSec(srcMp3)) || durationSec;

  // 2) Transcribe via NVIDIA Nemotron 3.5 ASR.
  const { segments, costUsd: sttCost } = await transcribeNemotron(apiKey, srcMp3, actualDurSec, dubDir);
  const wordCount = segments.reduce((sum, s) => sum + s.en.split(/\s+/).filter(Boolean).length, 0);
  if (wordCount < 6) {
    logger.info(
      { videoId: input.videoId, wordCount, sttCost },
      "ai-dubbing: skipping clip with minimal/no speech",
    );
    return;
  }

  // 3) Translate whole transcript into spoken Sri Lankan Sinhala via Gemini 3.1 Flash Lite (flex).
  const tr = await translateToSinhala(apiKey, input.title, segments);
  if (!tr.isEnglishSpeech) {
    logger.info(
      { videoId: input.videoId, wordCount, sttCost, trCost: tr.costUsd },
      "ai-dubbing: skipping non-English speech upload",
    );
    return;
  }

  // 4) Always publish EN + SI WebVTT subtitles first (works on Web + Mobile v1.0.9!).
  const enVtt = buildVtt(tr.segments, "en");
  const siVtt = buildVtt(tr.segments, "si");
  await saveSubtitleAssets(input.videoId, enVtt, siVtt, dubDir, input.storage);

  // 5) Synthesize Sinhala narrator audio segments (Qwen 3.1 primary -> 3-voice cast Fish S3 Pro fallback).
  const cast = await loadVoiceCast();
  const voiceProfile = pickVoiceProfile(input.videoId, tr.genre, cast);
  const instructions =
    GENRE_VOICE_INSTRUCTIONS[tr.genre] ?? GENRE_VOICE_INSTRUCTIONS.history_documentary;
  const modelsUsed = new Set<string>();
  const f0Values: number[] = [];
  for (let i = 0; i < tr.segments.length; i += 1) {
    const seg = tr.segments[i];
    const siText = seg.si.trim();
    if (!siText || !SINHALA_CHAR_RE.test(siText)) continue;
    const slotS =
      i + 1 < tr.segments.length
        ? Math.max(0.8, tr.segments[i + 1].start - seg.start - 0.05)
        : Math.max(0.8, actualDurSec - seg.start);
    const wps = siText.split(/\s+/).filter(Boolean).length / slotS;
    const speedHint = wps <= 2.3 ? env.aiDubbingFishSpeed : Math.min(1.26, env.aiDubbingFishSpeed + 0.08);
    const outMp3 = path.join(ttsDir, `seg_${String(seg.id).padStart(4, "0")}.mp3`);
    const { model: used, f0Hz } = await synthesizeSegment(
      apiKey,
      siText,
      instructions,
      outMp3,
      speedHint,
      voiceProfile,
    );
    modelsUsed.add(used);
    if (f0Hz > 0) f0Values.push(f0Hz);
  }

  if (modelsUsed.size === 0) {
    logger.info(
      { videoId: input.videoId },
      "ai-dubbing: subtitles uploaded; no Sinhala lines to voice",
    );
    return;
  }

  // 6) Sync Sinhala audio at exact absolute source timestamps + preserve ducked stereo BGM/SFX.
  const syncedSiM4a = path.join(dubDir, "sinhala_synced.m4a");
  const syncInfo = await buildSyncedSinhalaAudio(
    tr.segments,
    ttsDir,
    actualDurSec,
    syncDir,
    syncedSiM4a,
    input.inputPath,
  );

  // 7) Package split fMP4 audio tracks (`audio/original` + `audio/si`) and lossless-copy
  //    already-encoded video renditions into `v7_<name>/` (ZERO video re-encoding!).
  const origM4a = path.join(dubDir, "orig_audio.m4a");
  await runFfmpeg([
    "-y",
    "-v",
    "error",
    "-i",
    input.inputPath,
    "-vn",
    "-c:a",
    "aac",
    "-b:a",
    "96k",
    "-ar",
    "48000",
    "-ac",
    "2",
    origM4a,
  ]);
  await packageAudioHlsFmp4(origM4a, path.join(pkgDir, "audio", "original"));
  await packageAudioHlsFmp4(syncedSiM4a, path.join(pkgDir, "audio", "si"));

  for (const entry of input.variantEntries) {
    const srcPlaylist = path.resolve(input.outDir, entry.path);
    const dstDir = path.resolve(pkgDir, `v7_${entry.name}`);
    await fs.mkdir(dstDir, { recursive: true });
    await runFfmpeg(
      [
        "-y",
        "-v",
        "error",
        "-i",
        srcPlaylist,
        "-map",
        "0:v:0",
        "-an",
        "-c:v",
        "copy",
        "-f",
        "hls",
        "-hls_time",
        "4",
        "-hls_playlist_type",
        "vod",
        "-hls_segment_type",
        "fmp4",
        "-hls_fmp4_init_filename",
        "init.mp4",
        "-hls_segment_filename",
        "seg_%05d.m4s",
        "playlist.m3u8",
      ],
      dstDir,
    );
    await fs.access(path.join(dstDir, "init.mp4"));
  }

  const headers = [
    "#EXTM3U",
    "#EXT-X-VERSION:7",
    "#EXT-X-INDEPENDENT-SEGMENTS",
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="Original (EN)",LANGUAGE="en",DEFAULT=YES,AUTOSELECT=YES,URI="audio/original/playlist.m3u8"',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="සිංහල (AI)",LANGUAGE="si",DEFAULT=NO,AUTOSELECT=YES,URI="audio/si/playlist.m3u8"',
  ];
  const masterLines = [...headers];

  for (const entry of input.variantEntries) {
    const uri = `v7_${entry.name}/playlist.m3u8`;
    const inf = `#EXT-X-STREAM-INF:BANDWIDTH=${entry.bandwidth},RESOLUTION=${entry.width}x${entry.height},NAME="${entry.name}",AUDIO="audio"`;
    masterLines.push(inf, uri);
    // Single-variant wrapper keeps audio working on live Mobile v1.0.9 manual quality switch!
    const wrapperContent = `${[...headers, inf, uri].join("\n")}\n`;
    await fs.writeFile(path.join(pkgDir, `master_${entry.name}.m3u8`), wrapperContent, "utf8");
  }

  // 8) Upload all split fMP4 segments + wrappers FIRST, then swap master.m3u8 LAST (atomic!).
  const uploadedKeys = await input.storage.uploadDirectory(pkgDir, input.hlsPrefix);

  const masterLocal = path.join(dubDir, "master.m3u8");
  await fs.writeFile(masterLocal, `${masterLines.join("\n")}\n`, "utf8");
  await input.storage.uploadFile(
    `${input.hlsPrefix}/master.m3u8`,
    masterLocal,
    "application/vnd.apple.mpegurl",
  );

  // Point hls_<quality> assets at master_<quality>.m3u8 wrappers for Mobile v1.0.9.
  await prisma.$transaction(
    input.variantEntries.map((entry) => {
      const wKey = `${input.hlsPrefix}/master_${entry.name}.m3u8`;
      return prisma.videoAsset.updateMany({
        where: { videoId: input.videoId, type: `hls_${entry.name}` },
        data: { key: wKey, url: input.storage.publicUrl(wKey) },
      });
    }),
  );

  logger.info(
    {
      videoId: input.videoId,
      genre: tr.genre,
      voiceId: voiceProfile?.id ?? "default",
      bgmPreserved: syncInfo.bgmPreserved,
      tier: tr.serviceTier,
      segments: tr.segments.length,
      placed: syncInfo.placed,
      tempoAdjusted: syncInfo.tempoAdjusted,
      ttsModels: Array.from(modelsUsed),
      pitchHz: f0Values.length > 0 ? { min: Math.min(...f0Values), max: Math.max(...f0Values) } : null,
      uploadedFiles: uploadedKeys.length + 1,
      estCostUsd: Number((sttCost + tr.costUsd).toFixed(6)),
      elapsedMs: Date.now() - startedAt,
    },
    "ai-dubbing: dual-audio Sinhala HLS + EN/SI subtitles live on R2",
  );
}
