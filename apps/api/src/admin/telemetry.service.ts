import { createHash } from "crypto";
import { Inject, Injectable, OnModuleInit } from "@nestjs/common";
import type Redis from "ioredis";
import { z } from "zod";
import { PrismaService } from "../prisma/prisma.service";
import { REDIS_CLIENT } from "../redis/redis.constants";

const heartbeatSchema = z.object({
  sessionId: z.string().min(6).max(128),
  userId: z.string().optional().nullable(),
  userEmail: z.string().optional().nullable(),
  userDisplayName: z.string().optional().nullable(),
  userRole: z.string().optional().nullable(),
  ipv4Hint: z.string().optional().nullable(),
  ipv6Hint: z.string().optional().nullable(),
  cityHint: z.string().max(120).optional().nullable(),
  regionHint: z.string().max(120).optional().nullable(),
  countryHint: z.string().max(120).optional().nullable(),
  latHint: z.number().optional().nullable(),
  lngHint: z.number().optional().nullable(),
  ispHint: z.string().max(180).optional().nullable(),
  deviceModel: z.string().optional().nullable(),
  deviceCategory: z.enum(["Desktop", "Mobile", "Tablet"]).optional(),
  appPlatform: z.enum(["ANDROID_APP", "IOS_APP", "MOBILE_WEB", "DESKTOP_WEB"]).optional().nullable(),
  appVersion: z.string().max(40).optional().nullable(),
  osName: z.string().optional().nullable(),
  browserName: z.string().optional().nullable(),
  cpuCores: z.number().int().min(1).max(256).optional().nullable(),
  ramGb: z.number().min(0.25).max(1024).optional().nullable(),
  webglGpu: z.string().max(240).optional().nullable(),
  displayInfo: z.string().max(120).optional().nullable(),
  batteryLevel: z.number().int().min(0).max(100).optional().nullable(),
  batteryCharging: z.boolean().optional().nullable(),
  linkSpeedRtt: z.string().max(120).optional().nullable(),
  referrerSource: z.string().max(120).optional().nullable(),
  searchQuery: z.string().max(200).optional().nullable(),
  landingPage: z.string().max(240).optional(),
  activePage: z.string().max(240).optional(),
  timezone: z.string().max(80).optional().nullable(),
  durationSec: z.number().int().min(0).optional(),
});

interface PageStep {
  order: number;
  path: string;
  enteredAt: string;
}

interface GeoEnrichment {
  country: string;
  region: string;
  city: string;
  latitude: number;
  longitude: number;
  timezone: string;
  carrierIsp: string;
  asnRouting: string;
}

@Injectable()
export class TelemetryService implements OnModuleInit {
  private cachedSelfGeo: GeoEnrichment | null = null;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async onModuleInit() {
    // Resolve real public IP geolocation on startup & backfill legacy localhost placeholder records
    try {
      const realGeo = await this.resolveGeo("127.0.0.1", "Asia/Colombo");
      if (realGeo.city && !realGeo.city.toLowerCase().includes("unknown")) {
        await this.prisma.client.visitorSession
          .updateMany({
            where: {
              OR: [
                { city: { contains: "Localhost" } },
                { ipAddress: "127.0.0.1", city: "Colombo" },
                { ipAddress: "::1", city: "Colombo" },
              ],
            },
            data: {
              city: realGeo.city,
              region: realGeo.region,
              country: realGeo.country,
              latitude: realGeo.latitude,
              longitude: realGeo.longitude,
              carrierIsp: realGeo.carrierIsp,
              asnRouting: realGeo.asnRouting,
            },
          })
          .catch(() => {});

        await this.prisma.client.view
          .updateMany({
            where: {
              OR: [
                { city: { contains: "Localhost" } },
                { city: "Colombo" },
              ],
            },
            data: {
              city: realGeo.city,
              country: realGeo.country,
            },
          })
          .catch(() => {});
      }
    } catch {}

    // Ensure lightweight table exists for persistent first-visit onboarding tracking by hashed IP/device
    try {
      await this.prisma.client.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS xhare_onboarding_seen (
          visitor_key TEXT PRIMARY KEY,
          seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
    } catch {}
  }

  private buildOnboardingKeys(
    meta: { ip?: string; forwardedFor?: string; cfIp?: string; userAgent?: string },
    deviceFp?: string,
  ): string[] {
    const { ipv4, ipv6 } = this.extractIps(meta);
    const clientIp = ipv4 || ipv6 || (meta.ip || "unknown").trim();
    const salt = process.env.JWT_SECRET || "xhare-onboarding-salt";
    const hash = (raw: string) =>
      createHash("sha256").update(`${salt}:${raw}`).digest("hex").slice(0, 32);

    const keys: string[] = [];
    if (clientIp && clientIp !== "unknown" && clientIp !== "127.0.0.1" && clientIp !== "::1") {
      keys.push(`ip:${hash(clientIp)}`);
    }
    const cleanFp = (deviceFp || "").trim().slice(0, 128);
    if (cleanFp) {
      keys.push(`fp:${hash(`${clientIp}|${cleanFp}`)}`);
    }
    if (keys.length === 0) {
      keys.push(`ua:${hash(`${clientIp}|${meta.userAgent || "anon"}`)}`);
    }
    return keys;
  }

  async getOnboardingStatus(
    meta: { ip?: string; forwardedFor?: string; cfIp?: string; userAgent?: string },
    deviceFp?: string,
  ): Promise<{ seen: boolean }> {
    const keys = this.buildOnboardingKeys(meta, deviceFp);
    for (const key of keys) {
      try {
        const cached = await this.redis.get(`xhare:tour_seen:${key}`);
        if (cached === "1") return { seen: true };
      } catch {}
    }

    try {
      const rows = await this.prisma.client.$queryRawUnsafe<Array<{ visitor_key: string }>>(
        `SELECT visitor_key FROM xhare_onboarding_seen WHERE visitor_key = ANY($1::text[]) LIMIT 1`,
        keys,
      );
      if (rows.length > 0) {
        for (const key of keys) {
          await this.redis.setex(`xhare:tour_seen:${key}`, 60 * 60 * 24 * 365, "1").catch(() => {});
        }
        return { seen: true };
      }
    } catch {}

    return { seen: false };
  }

  async markOnboardingSeen(
    meta: { ip?: string; forwardedFor?: string; cfIp?: string; userAgent?: string },
    deviceFp?: string,
  ): Promise<{ seen: true }> {
    const keys = this.buildOnboardingKeys(meta, deviceFp);
    for (const key of keys) {
      await this.redis.setex(`xhare:tour_seen:${key}`, 60 * 60 * 24 * 365, "1").catch(() => {});
      await this.prisma.client
        .$executeRawUnsafe(
          `INSERT INTO xhare_onboarding_seen (visitor_key, seen_at) VALUES ($1, NOW()) ON CONFLICT (visitor_key) DO NOTHING`,
          key,
        )
        .catch(() => {});
    }
    return { seen: true };
  }

  async recordHeartbeat(raw: unknown, meta: { ip?: string; forwardedFor?: string; cfIp?: string; userAgent?: string }) {
    const input = heartbeatSchema.parse(raw);
    const { ipv4, ipv6 } = this.extractIps(meta, input.ipv4Hint ?? undefined, input.ipv6Hint ?? undefined);
    const stackMode =
      ipv4 && ipv6 ? "Dual-Stack (IPv4 + IPv6)" : ipv6 ? "IPv6 Only" : "IPv4 Only";

    const lookupIp = ipv4 || ipv6 || "127.0.0.1";
    const resolvedGeo = await this.resolveGeo(lookupIp, input.timezone ?? undefined);
    const geo: GeoEnrichment = {
      country: input.countryHint || resolvedGeo.country,
      region: input.regionHint || resolvedGeo.region,
      city: input.cityHint || resolvedGeo.city,
      latitude: typeof input.latHint === "number" ? input.latHint : resolvedGeo.latitude,
      longitude: typeof input.lngHint === "number" ? input.lngHint : resolvedGeo.longitude,
      timezone: input.timezone || resolvedGeo.timezone,
      carrierIsp: input.ispHint || resolvedGeo.carrierIsp,
      asnRouting: resolvedGeo.asnRouting,
    };

    const existing = await this.prisma.client.visitorSession.findUnique({
      where: { sessionId: input.sessionId },
    });

    const now = new Date();
    const activePage = input.activePage || "/";
    const landingPage = existing?.landingPage || input.landingPage || activePage;

    const existingTrail = Array.isArray(existing?.pagesVisited)
      ? (existing.pagesVisited as unknown as PageStep[])
      : [];

    const trail = [...existingTrail];
    const lastStep = trail[trail.length - 1];
    if (!lastStep || lastStep.path !== activePage) {
      trail.push({
        order: trail.length + 1,
        path: activePage,
        enteredAt: now.toISOString(),
      });
    }
    const trimmedTrail = trail.slice(-40);

    const ua = meta.userAgent || "";
    const inferredDevice =
      input.deviceCategory ||
      (input.appPlatform === "ANDROID_APP" || input.appPlatform === "IOS_APP"
        ? "Mobile"
        : /mobile|iphone|android/i.test(ua) && !/ipad|tablet/i.test(ua)
          ? "Mobile"
          : /ipad|tablet/i.test(ua)
            ? "Tablet"
            : "Desktop");

    const resolvedBrowserName =
      input.browserName ||
      (input.appPlatform === "ANDROID_APP"
        ? `XHARE Android App${input.appVersion ? ` v${input.appVersion}` : ""}`
        : input.appPlatform === "IOS_APP"
          ? `XHARE iOS App${input.appVersion ? ` v${input.appVersion}` : ""}`
          : input.appPlatform === "MOBILE_WEB"
            ? `XHARE Mobile Web (${parseBrowserFromUa(ua)})`
            : parseBrowserFromUa(ua));

    const resolvedOsName =
      input.osName ||
      (input.appPlatform === "ANDROID_APP"
        ? "Android (Mobile App)"
        : input.appPlatform === "IOS_APP"
          ? "iOS (Mobile App)"
          : parseOsFromUa(ua));

    const resolvedDeviceModel =
      input.deviceModel ||
      (input.appPlatform === "ANDROID_APP"
        ? "Android Phone (XHARE APK)"
        : input.appPlatform === "IOS_APP"
          ? "iPhone (XHARE App)"
          : inferredDevice === "Mobile"
            ? "Mobile Device"
            : "PC Workstation (desktop)");

    const durationSec = Math.max(
      existing?.durationSec ?? 0,
      input.durationSec ?? 0,
      existing ? Math.floor((now.getTime() - existing.createdAt.getTime()) / 1000) : 0,
    );

    const session = await this.prisma.client.visitorSession.upsert({
      where: { sessionId: input.sessionId },
      create: {
        sessionId: input.sessionId,
        userId: input.userId ?? null,
        userEmail: input.userEmail ?? null,
        userDisplayName: input.userDisplayName ?? null,
        userRole: input.userRole ?? "GUEST",
        ipAddress: ipv4 || ipv6 || "127.0.0.1",
        ipv6Address: ipv6 ?? null,
        stackMode,
        carrierIsp: geo.carrierIsp,
        asnRouting: geo.asnRouting,
        linkSpeedRtt: input.linkSpeedRtt ?? "Broadband / Local",
        country: geo.country,
        region: geo.region,
        city: geo.city,
        latitude: geo.latitude,
        longitude: geo.longitude,
        timezone: input.timezone || geo.timezone,
        deviceModel: resolvedDeviceModel,
        deviceCategory: inferredDevice,
        osName: resolvedOsName,
        browserName: resolvedBrowserName,
        cpuCores: input.cpuCores ?? null,
        ramGb: input.ramGb ?? null,
        webglGpu: input.webglGpu ?? null,
        displayInfo: input.displayInfo ?? null,
        batteryLevel: input.batteryLevel ?? null,
        batteryCharging: input.batteryCharging ?? null,
        referrerSource: input.referrerSource || "Direct",
        searchQuery: input.searchQuery || "Direct / Organic",
        landingPage,
        activePage,
        pagesVisited: trimmedTrail as unknown as object,
        durationSec,
        isOnline: true,
        lastSeenAt: now,
      },
      update: {
        userId: input.userId !== undefined ? input.userId : existing?.userId,
        userEmail: input.userEmail !== undefined ? input.userEmail : existing?.userEmail,
        userDisplayName:
          input.userDisplayName !== undefined ? input.userDisplayName : existing?.userDisplayName,
        userRole: input.userRole !== undefined ? input.userRole : existing?.userRole,
        ipAddress: ipv4 || ipv6 || existing?.ipAddress || "127.0.0.1",
        ipv6Address: ipv6 ?? existing?.ipv6Address ?? null,
        stackMode,
        country: geo.country,
        region: geo.region,
        city: geo.city,
        latitude: geo.latitude,
        longitude: geo.longitude,
        carrierIsp: geo.carrierIsp,
        asnRouting: geo.asnRouting,
        linkSpeedRtt: input.linkSpeedRtt ?? existing?.linkSpeedRtt,
        deviceModel: input.deviceModel ?? existing?.deviceModel ?? resolvedDeviceModel,
        deviceCategory: inferredDevice,
        osName: input.osName ?? existing?.osName ?? resolvedOsName,
        browserName: input.browserName ?? existing?.browserName ?? resolvedBrowserName,
        cpuCores: input.cpuCores ?? existing?.cpuCores,
        ramGb: input.ramGb ?? existing?.ramGb,
        webglGpu: input.webglGpu ?? existing?.webglGpu,
        displayInfo: input.displayInfo ?? existing?.displayInfo,
        batteryLevel: input.batteryLevel ?? existing?.batteryLevel,
        batteryCharging: input.batteryCharging ?? existing?.batteryCharging,
        searchQuery: input.searchQuery ?? existing?.searchQuery,
        activePage,
        pagesVisited: trimmedTrail as unknown as object,
        durationSec,
        isOnline: true,
        lastSeenAt: now,
      },
    });

    await this.redis.setex(`presence:session:${input.sessionId}`, 120, "1").catch(() => {});
    return { ok: true, sessionId: session.sessionId, activePage };
  }

  async getLiveTelemetry() {
    const cutoffOnline = new Date(Date.now() - 120_000);
    const cutoff24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

    await this.prisma.client.visitorSession
      .updateMany({
        where: { isOnline: true, lastSeenAt: { lt: cutoffOnline } },
        data: { isOnline: false },
      })
      .catch(() => {});

    const sessions = await this.prisma.client.visitorSession.findMany({
      where: { lastSeenAt: { gte: cutoff24h } },
      orderBy: [{ isOnline: "desc" }, { lastSeenAt: "desc" }],
      take: 150,
    });

    const onlineSessions = sessions.filter((s) => s.lastSeenAt >= cutoffOnline);
    const signedInCount = new Set(sessions.filter((s) => s.userId).map((s) => s.userId)).size;
    const isAppSession = (s: (typeof sessions)[number]) =>
      /xhare\s+(android|ios)\s+app/i.test(s.browserName || "") ||
      /\(mobile app\)|xhare apk/i.test(`${s.osName || ""} ${s.deviceModel || ""}`);
    const isMobileWebSession = (s: (typeof sessions)[number]) =>
      !isAppSession(s) && (s.deviceCategory === "Mobile" || s.deviceCategory === "Tablet" || (s.activePage || "").startsWith("/mobile"));

    const mobileAppCount = sessions.filter(isAppSession).length;
    const mobileWebCount = sessions.filter(isMobileWebSession).length;
    const mobileCount = sessions.filter((s) => s.deviceCategory === "Mobile" || s.deviceCategory === "Tablet" || isAppSession(s)).length;
    const desktopCount = sessions.filter((s) => s.deviceCategory === "Desktop" && !isAppSession(s)).length;
    const dualStackCount = sessions.filter((s) => s.stackMode.includes("Dual-Stack")).length;

    const ispMap = new Map<string, number>();
    const countryMap = new Map<string, number>();
    const cityMap = new Map<string, number>();
    const browserMap = new Map<string, number>();
    const platformMap = new Map<string, number>();

    for (const s of sessions) {
      const isp = s.carrierIsp || "Unknown ISP";
      ispMap.set(isp, (ispMap.get(isp) ?? 0) + 1);
      const c = s.country || "Unknown";
      countryMap.set(c, (countryMap.get(c) ?? 0) + 1);
      const city = (s.city || "Unknown").replace(/\s*\(Localhost Dev\)/i, "");
      cityMap.set(city, (cityMap.get(city) ?? 0) + 1);
      const b = s.browserName || "Other";
      browserMap.set(b, (browserMap.get(b) ?? 0) + 1);
      const plat = isAppSession(s)
        ? "Android / Mobile App"
        : isMobileWebSession(s)
          ? "Mobile Web"
          : s.deviceCategory === "Tablet"
            ? "Tablet"
            : "Desktop Web";
      platformMap.set(plat, (platformMap.get(plat) ?? 0) + 1);
    }

    return {
      summary: {
        onlineNow: onlineSessions.length,
        totalSessions24h: sessions.length,
        signedInAccounts: signedInCount,
        mobileAppCount,
        mobileWebCount,
        mobileCount,
        desktopCount,
        dualStackCount,
        topCarriers: [...ispMap.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 6)
          .map(([name, count]) => ({ name, count })),
        topCountries: [...countryMap.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 6)
          .map(([name, count]) => ({ name, count })),
        topCities: [...cityMap.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 8)
          .map(([name, count]) => ({ name, count })),
        platforms: [...platformMap.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([name, count]) => ({ name, count })),
        browsers: [...browserMap.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([name, count]) => ({ name, count })),
      },
      items: sessions.map((s) => ({
        ...s,
        online: s.lastSeenAt >= cutoffOnline,
        clientPlatform: isAppSession(s)
          ? "Android App"
          : isMobileWebSession(s)
            ? "Mobile Web"
            : "Desktop Web",
      })),
    };
  }

  private extractIps(
    meta: { ip?: string; forwardedFor?: string; cfIp?: string },
    ipv4Hint?: string,
    ipv6Hint?: string,
  ): { ipv4: string | null; ipv6: string | null } {
    const candidates = [
      meta.cfIp,
      ...(meta.forwardedFor ? meta.forwardedFor.split(",").map((x) => x.trim()) : []),
      meta.ip,
      ipv4Hint,
      ipv6Hint,
    ].filter(Boolean) as string[];

    let ipv4: string | null = null;
    let ipv6: string | null = null;

    for (let raw of candidates) {
      if (raw.startsWith("::ffff:")) raw = raw.slice(7);
      if (raw === "::1") {
        if (!ipv6) ipv6 = "::1";
        if (!ipv4) ipv4 = "127.0.0.1";
      } else if (raw.includes(":")) {
        if (!ipv6) ipv6 = raw;
      } else if (/^\d{1,3}(\.\d{1,3}){3}$/.test(raw)) {
        if (!ipv4) ipv4 = raw;
      }
    }
    return { ipv4, ipv6 };
  }

  private async resolveGeo(ip: string, tzHint?: string): Promise<GeoEnrichment> {
    const isPrivateOrLoopback =
      ip === "127.0.0.1" ||
      ip === "::1" ||
      ip.startsWith("10.") ||
      ip.startsWith("192.168.") ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(ip);

    if (isPrivateOrLoopback && this.cachedSelfGeo) {
      return this.cachedSelfGeo;
    }

    const cacheKey = isPrivateOrLoopback ? "telemetry:geo:public-self" : `telemetry:geo:${ip}`;
    const cached = await this.redis.get(cacheKey).catch(() => null);
    if (cached) {
      try {
        const parsed = JSON.parse(cached) as GeoEnrichment;
        if (isPrivateOrLoopback) this.cachedSelfGeo = parsed;
        return parsed;
      } catch {}
    }

    // 1. Primary live Geo-IP lookup via ipwho.is (resolves caller's public IP automatically when path is omitted)
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 1800);
      const targetUrl = isPrivateOrLoopback
        ? "https://ipwho.is/"
        : `https://ipwho.is/${encodeURIComponent(ip)}`;
      const res = await fetch(targetUrl, { signal: controller.signal });
      clearTimeout(timeout);
      if (res.ok) {
        const data = (await res.json()) as {
          success?: boolean;
          country?: string;
          country_code?: string;
          region?: string;
          city?: string;
          latitude?: number;
          longitude?: number;
          timezone?: { id?: string };
          connection?: { isp?: string; asn?: number; org?: string };
        };
        if (data.success && data.city) {
          const resolved: GeoEnrichment = {
            country: `${data.country || "Sri Lanka"}${data.country_code ? ` (${data.country_code})` : ""}`,
            region: data.region || "Sri Lanka",
            city: data.city,
            latitude: data.latitude ?? 7.2523,
            longitude: data.longitude ?? 80.3436,
            timezone: data.timezone?.id || tzHint || "Asia/Colombo",
            carrierIsp: data.connection?.isp || data.connection?.org || "Broadband ISP",
            asnRouting: data.connection?.asn ? `AS${data.connection.asn}` : "AS-PUBLIC",
          };
          if (isPrivateOrLoopback) this.cachedSelfGeo = resolved;
          await this.redis.setex(cacheKey, 3600, JSON.stringify(resolved)).catch(() => {});
          return resolved;
        }
      }
    } catch {}

    // 2. Secondary fallback via ip-api.com (omitting IP resolves caller's public IP)
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 1500);
      const targetUrl = isPrivateOrLoopback
        ? "http://ip-api.com/json/?fields=status,country,countryCode,regionName,city,lat,lon,timezone,isp,as"
        : `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,countryCode,regionName,city,lat,lon,timezone,isp,as`;
      const res = await fetch(targetUrl, { signal: controller.signal });
      clearTimeout(timeout);
      if (res.ok) {
        const data = (await res.json()) as {
          status?: string;
          country?: string;
          countryCode?: string;
          regionName?: string;
          city?: string;
          lat?: number;
          lon?: number;
          timezone?: string;
          isp?: string;
          as?: string;
        };
        if (data.status === "success" && data.city) {
          const resolved: GeoEnrichment = {
            country: `${data.country || "Unknown"}${data.countryCode ? ` (${data.countryCode})` : ""}`,
            region: data.regionName || "Unknown Region",
            city: data.city,
            latitude: data.lat ?? 0,
            longitude: data.lon ?? 0,
            timezone: data.timezone || tzHint || "UTC",
            carrierIsp: data.isp || "Broadband ISP",
            asnRouting: data.as || "AS-UNKNOWN",
          };
          if (isPrivateOrLoopback) this.cachedSelfGeo = resolved;
          await this.redis.setex(cacheKey, 3600, JSON.stringify(resolved)).catch(() => {});
          return resolved;
        }
      }
    } catch {}

    return {
      country: "Sri Lanka (LK)",
      region: "Sabaragamuwa Province",
      city: "Kegalle",
      latitude: 7.2523,
      longitude: 80.3436,
      timezone: tzHint || "Asia/Colombo",
      carrierIsp: "Sri Lanka Telecom Ltd",
      asnRouting: "AS9329",
    };
  }
}

function parseOsFromUa(ua: string): string {
  if (/Windows NT/i.test(ua)) return "Windows 10/11";
  if (/Mac OS X/i.test(ua) && !/iPhone|iPad/i.test(ua)) return "macOS";
  if (/Android/i.test(ua)) return "Android";
  if (/iPhone|iPad|iOS/i.test(ua)) return "iOS";
  if (/Linux/i.test(ua)) return "Linux";
  return "Unknown OS";
}

function parseBrowserFromUa(ua: string): string {
  const edge = /Edg\/(\d+)/.exec(ua);
  if (edge) return `Edge ${edge[1]}`;
  const chrome = /Chrome\/(\d+)/.exec(ua);
  if (chrome && !/OPR\//.test(ua)) return `Chrome ${chrome[1]}`;
  const firefox = /Firefox\/(\d+)/.exec(ua);
  if (firefox) return `Firefox ${firefox[1]}`;
  const safari = /Version\/(\d+).*Safari/.exec(ua);
  if (safari) return `Safari ${safari[1]}`;
  return "Web Browser";
}
