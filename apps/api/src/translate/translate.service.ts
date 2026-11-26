import { createHash } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type Redis from "ioredis";
import { REDIS_CLIENT } from "../redis/redis.constants";

/**
 * Multi-provider translation service for Xhare:
 * 1) Tries configured LibreTranslate instance (`LIBRETRANSLATE_URL` / optional API key)
 * 2) Automatically falls back cleanly to Google gtx & MyMemory so UI/caption/subtitle translation never fails.
 */
@Injectable()
export class TranslateService {
  private readonly logger = new Logger(TranslateService.name);

  constructor(
    private readonly config: ConfigService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async translateOne(text: string, target: string, source = "auto"): Promise<string> {
    const clean = text.trim();
    if (!clean || target === source) return text;

    const hash = createHash("sha1").update(`${source}:${target}:${clean}`).digest("hex");
    const cacheKey = `tr:v1:${hash}`;
    const cached = await this.redis.get(cacheKey).catch(() => null);
    if (cached) return cached;

    let translated: string | null = null;

    // 1) Optional LibreTranslate endpoint
    const libreUrl = this.config.get<string>("LIBRETRANSLATE_URL", "").trim();
    const libreKey = this.config.get<string>("LIBRETRANSLATE_API_KEY", "").trim();
    if (libreUrl || libreKey) {
      try {
        const endpoint = (libreUrl || "https://libretranslate.com/translate").replace(/\/+$/, "");
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json", "User-Agent": "Xhare/1.0" },
          body: JSON.stringify({
            q: clean,
            source: source === "auto" ? "auto" : source,
            target,
            format: "text",
            ...(libreKey ? { api_key: libreKey } : {}),
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { translatedText?: string };
          if (data?.translatedText) translated = data.translatedText;
        }
      } catch {}
    }

    // 2) Fast keyless fallback (translate.googleapis.com gtx)
    if (!translated) {
      try {
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
          source || "auto",
        )}&tl=${encodeURIComponent(target)}&dt=t&q=${encodeURIComponent(clean)}`;
        const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
        if (res.ok) {
          const json = (await res.json()) as unknown[];
          if (Array.isArray(json?.[0])) {
            const joined = (json[0] as unknown[])
              .map((seg) => (Array.isArray(seg) ? String(seg[0] ?? "") : ""))
              .join("");
            if (joined.trim()) translated = joined.trim();
          }
        }
      } catch (err) {
        this.logger.debug(`GTX translate fallback failed: ${err}`);
      }
    }

    // 3) MyMemory secondary fallback
    if (!translated) {
      try {
        const srcLang = source && source !== "auto" ? source : "en";
        if (srcLang !== target) {
          const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
            clean.slice(0, 450),
          )}&langpair=${encodeURIComponent(`${srcLang}|${target}`)}`;
          const res = await fetch(url);
          if (res.ok) {
            const json = (await res.json()) as { responseData?: { translatedText?: string } };
            if (json?.responseData?.translatedText) {
              translated = json.responseData.translatedText;
            }
          }
        }
      } catch {}
    }

    const result = translated || text;
    if (translated) {
      await this.redis.set(cacheKey, result, "EX", 60 * 60 * 24).catch(() => {});
    }
    return result;
  }

  async translateBatch(
    input: string | string[],
    target: string,
    source = "auto",
  ): Promise<{ translations: string[] }> {
    const list = Array.isArray(input) ? input.slice(0, 80) : [input];
    const translations = await Promise.all(
      list.map((item) => this.translateOne(item, target, source)),
    );
    return { translations };
  }
}
