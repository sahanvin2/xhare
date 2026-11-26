import { Inject, Injectable } from "@nestjs/common";
import type Redis from "ioredis";
import { z } from "zod";
import { privacySettingsSchema } from "@xhare/config";
import { PrismaService } from "../prisma/prisma.service";
import { REDIS_CLIENT } from "../redis/redis.constants";

const PRIVACY_KEY = (userId: string): string => `settings:privacy:${userId}`;
const LANGUAGE_KEY = (userId: string): string => `settings:language:${userId}`;
const CONTENT_KEY = (userId: string): string => `settings:content:${userId}`;

const languageSchema = z.object({
  appLanguage: z.string().min(2).max(12).default("en"),
  region: z.string().min(2).max(8).default("LK"),
  translateLanguage: z.string().min(2).max(12).default("en"),
  autoTranslate: z.boolean().default(false),
  bilingualSubs: z.boolean().default(true),
});

const contentPrefsSchema = z.object({
  restrictedMode: z.boolean().default(false),
  autoplay: z.boolean().default(true),
  language: z.string().min(2).max(12).default("en"),
  videoQuality: z.enum(["auto", "high", "data_saver"]).default("auto"),
  keywords: z.array(z.string().max(40)).max(50).default([]),
});

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async getPrivacy(userId: string) {
    const raw = await this.redis.get(PRIVACY_KEY(userId));
    if (raw) return JSON.parse(raw);
    const user = await this.prisma.client.user.findUnique({ where: { id: userId } });
    return {
      profileVisibility: user?.isPrivate ? "PRIVATE" : "PUBLIC",
      allowComments: true,
      commentPermission: "EVERYONE",
      allowDuet: true,
      allowStitch: true,
      allowDownload: true,
      allowFindByPhone: false,
      allowFindByEmail: false,
      showLikedVideos: true,
      showFollowing: true,
      directMessages: "EVERYONE",
    };
  }

  async updatePrivacy(userId: string, raw: unknown) {
    const settings = privacySettingsSchema.passthrough().parse(raw);
    await this.redis.set(PRIVACY_KEY(userId), JSON.stringify(settings));
    await this.prisma.client.user.update({
      where: { id: userId },
      data: { isPrivate: settings.profileVisibility === "PRIVATE" },
    });
    return settings;
  }

  async getLanguage(userId: string) {
    const raw = await this.redis.get(LANGUAGE_KEY(userId));
    if (raw) return JSON.parse(raw);
    return {
      appLanguage: "en",
      region: "LK",
      translateLanguage: "en",
      autoTranslate: false,
      bilingualSubs: true,
    };
  }

  async updateLanguage(userId: string, raw: unknown) {
    const settings = languageSchema.parse(raw);
    await this.redis.set(LANGUAGE_KEY(userId), JSON.stringify(settings));
    return settings;
  }

  async getContent(userId: string) {
    const raw = await this.redis.get(CONTENT_KEY(userId));
    if (raw) return JSON.parse(raw);
    return {
      restrictedMode: false,
      autoplay: true,
      language: "en",
      videoQuality: "auto",
      keywords: [],
    };
  }

  async updateContent(userId: string, raw: unknown) {
    const settings = contentPrefsSchema.parse(raw);
    await this.redis.set(CONTENT_KEY(userId), JSON.stringify(settings));
    return settings;
  }
}