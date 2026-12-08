import { BadRequestException, Injectable } from "@nestjs/common";
import { Prisma } from "@xhare/db";
import { PrismaService } from "../prisma/prisma.service";
import { adTargetingSchema } from "./advertising.types";
import { ageAt, countryCode, districtFor, matchesAudience, type AudienceSignals } from "./audience-targeting";

@Injectable()
export class AdAudienceService {
  constructor(private readonly prisma: PrismaService) {}

  async preview(raw: unknown) {
    const parsed = adTargetingSchema.safeParse(raw);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((issue) => issue.message).join(" "));
    const target = parsed.data;
    const db = this.prisma.client;

    const [samples, sessionRows, countsRows] = await Promise.all([
      db.$queryRaw<Array<Record<string, any>>>`
        WITH activity AS (
          SELECT user_id,SUM(GREATEST(duration_sec,0))::float / GREATEST(COUNT(DISTINCT (created_at AT TIME ZONE 'Asia/Colombo')::date),1) / 60 AS daily_minutes
          FROM visitor_sessions WHERE user_id IS NOT NULL AND last_seen_at >= NOW()-INTERVAL '30 days' GROUP BY user_id
        )
        SELECT DISTINCT ON (v.user_id) v.user_id,v.country,v.region,v.city,v.device_category,v.os_name,
          COALESCE(p.birthday,u.date_of_birth) birthday,p.pronoun gender,a.daily_minutes
        FROM visitor_sessions v JOIN users u ON u.id=v.user_id
        LEFT JOIN profiles p ON p.user_id=u.id AND p.deleted_at IS NULL JOIN activity a ON a.user_id=u.id
        WHERE v.last_seen_at >= NOW()-INTERVAL '30 days' AND u.deleted_at IS NULL AND NOT u.is_suspended
        ORDER BY v.user_id,v.last_seen_at DESC LIMIT 5000`,
      db.$queryRaw<Array<Record<string, any>>>`
        SELECT country, region, city, device_category, os_name, COUNT(*)::text AS cnt
        FROM visitor_sessions
        WHERE last_seen_at >= NOW() - INTERVAL '30 days'
        GROUP BY country, region, city, device_category, os_name`
        .catch(() => []),
      db.$queryRaw<Array<Record<string, any>>>`
        SELECT
          (SELECT COUNT(*)::text FROM users WHERE deleted_at IS NULL AND NOT is_suspended) AS total_users,
          (SELECT COUNT(*)::text FROM videos WHERE deleted_at IS NULL AND status = 'PUBLISHED' AND visibility = 'PUBLIC') AS total_videos`
        .catch(() => [{ total_users: "0", total_videos: "0" }]),
    ]);

    const ids = samples.map((row) => row.user_id as string);
    const [interestRows, preferenceRows] = ids.length
      ? await Promise.all([
          db
            .$queryRaw<Array<Record<string, any>>>`
              SELECT ui.user_id,ARRAY_AGG(t.name) FILTER (WHERE NOT ui.explicit_excluded AND (ui.explicit_selected OR ui.interaction_count>0)) interests,
                COALESCE(p.personalization_enabled,true) AND NOT COALESCE(p.non_personalized_mode,false) personalization
              FROM xhare_user_interests ui JOIN xhare_topics t ON t.id=ui.topic_id
              LEFT JOIN xhare_user_preferences p ON p.user_id=ui.user_id WHERE ui.user_id IN (${Prisma.join(ids)})
              GROUP BY ui.user_id,p.personalization_enabled,p.non_personalized_mode`
            .catch(() => []),
          db
            .$queryRaw<
              Array<{ user_id: string; personalization_enabled: boolean; non_personalized_mode: boolean; preferred_languages: string[] }>
            >`
              SELECT user_id,personalization_enabled,non_personalized_mode,preferred_languages
              FROM xhare_user_preferences WHERE user_id IN (${Prisma.join(ids)})`
            .catch(() => []),
        ])
      : [[], []];

    const signals = new Map(interestRows.map((row) => [row.user_id, row]));
    const preferences = new Map(preferenceRows.map((row) => [row.user_id, row]));
    const ageGroups = new Map<string, number>([["18–24", 0], ["25–34", 0], ["35–44", 0], ["45–54", 0], ["55+", 0]]);
    const genders = new Map<string, number>([["Male", 0], ["Female", 0], ["Unspecified", 0]]);
    const locations = new Map<string, number>();
    const devices = new Map<string, number>();
    let matched = 0, unknownAge = 0, unknownLocation = 0, optedOut = 0;

    for (const row of samples) {
      const pref = preferences.get(row.user_id);
      const rawGender = String(row.gender || "").toUpperCase();
      const gender = ["MALE", "HE/HIM"].includes(rawGender) ? "MALE" : ["FEMALE", "SHE/HER"].includes(rawGender) ? "FEMALE" : null;
      const viewer: AudienceSignals = {
        country: countryCode(row.country, target.countries),
        district: districtFor(row.city, row.region),
        city: row.city,
        age: ageAt(row.birthday),
        gender,
        device: String(row.device_category).toUpperCase(),
        os: row.os_name,
        interests: signals.get(row.user_id)?.interests || [],
        minutesPerDay: row.daily_minutes === null ? null : Number(row.daily_minutes),
        personalization: pref ? pref.personalization_enabled && !pref.non_personalized_mode : false,
        languages: Array.isArray(pref?.preferred_languages) ? pref.preferred_languages : [],
      };
      if (viewer.age === null) unknownAge++;
      if (!viewer.country || (viewer.country === "LK" && !viewer.district)) unknownLocation++;
      if (!viewer.personalization) optedOut++;
      if (!matchesAudience(target, viewer)) continue;
      matched++;
      if (viewer.age !== null) {
        const bracket = viewer.age < 25 ? "18–24" : viewer.age < 35 ? "25–34" : viewer.age < 45 ? "35–44" : viewer.age < 55 ? "45–54" : "55+";
        ageGroups.set(bracket, (ageGroups.get(bracket) || 0) + 1);
      }
      const label = gender === "MALE" ? "Male" : gender === "FEMALE" ? "Female" : "Unspecified";
      genders.set(label, (genders.get(label) || 0) + 1);
      const location = viewer.country === "LK" ? viewer.district || "Unknown district" : viewer.country!;
      locations.set(location, (locations.get(location) || 0) + 1);
      devices.set(viewer.device, (devices.get(viewer.device) || 0) + 1);
    }

    // Anonymous + signed-in 30-day session geo + device + OS reach (strictly using exact matchesAudience semantics).
    let sampledSessions30d = 0;
    let matchedSessions30d = 0;
    const sessionLocations = new Map<string, number>();
    const sessionDevices = new Map<string, number>();
    for (const s of sessionRows) {
      const cnt = Number(s.cnt || 0);
      sampledSessions30d += cnt;
      const dev = String(s.device_category || "DESKTOP").toUpperCase();
      const cc = countryCode(s.country, target.countries);
      const dist = districtFor(s.city, s.region);
      const anonViewer: AudienceSignals = {
        country: cc,
        district: dist,
        city: s.city,
        age: null,
        gender: null,
        device: dev,
        os: s.os_name,
        interests: [],
        minutesPerDay: null,
        personalization: false,
        languages: [],
      };
      if (!matchesAudience(target, anonViewer)) continue;
      matchedSessions30d += cnt;
      const loc = cc === "LK" ? dist || "Sri Lanka (Unspecified District)" : cc || "Unknown";
      sessionLocations.set(loc, (sessionLocations.get(loc) || 0) + cnt);
      sessionDevices.set(dev, (sessionDevices.get(dev) || 0) + cnt);
    }

    const bars = (values: Map<string, number>) =>
      [...values]
        .sort((a, b) => b[1] - a[1])
        .map(([name, count]) => ({ name, count }));

    return {
      source: "first-party observed account & 30d session activity",
      windowDays: 30,
      timezone: "Asia/Colombo",
      generatedAt: new Date().toISOString(),
      sampledAccounts: samples.length,
      matchedAccounts: matched,
      sampledSessions30d,
      matchedSessions30d,
      totalRegisteredUsers: Number(countsRows[0]?.total_users || 0),
      totalPublishedVideos: Number(countsRows[0]?.total_videos || 0),
      sampleLimit: 5000,
      capped: samples.length === 5000,
      unknownAge,
      unknownLocation,
      optedOut,
      ageGroups: [...ageGroups].map(([name, count]) => ({ name, count })),
      genders: [...genders].map(([name, count]) => ({ name, count })),
      locations: bars(locations.size ? locations : sessionLocations).slice(0, 10),
      devices: bars(devices.size ? devices : sessionDevices),
      notes: [
        "30-day session reach measures all observed web/app visits (anonymous + signed-in) matching geo, device, OS, and unrestricted targeting.",
        "Adding restricted age, gender, interest, language, or engagement filters limits delivery strictly to profile-verified accounts with personalization enabled.",
        "Towns narrow their parent district; empty districts/towns deliver nationwide across Sri Lanka (recommended for maximum fill).",
      ],
    };
  }
}
