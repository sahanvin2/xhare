import { ALL_SRI_LANKA_DISTRICTS, ALL_SRI_LANKA_TOWNS } from "@xhare/config";
import type { z } from "zod";
import type { adTargetingSchema } from "./advertising.types";

export type AdTargeting = z.infer<typeof adTargetingSchema>;
export interface AudienceSignals {
  country: string | null; district: string | null; city: string | null; age: number | null;
  gender: string | null; device: string; os: string | null; interests: string[]; minutesPerDay: number | null;
  languages?: string[]; personalization: boolean;
}
const clean = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function ageAt(birth: Date | string | null, now = new Date()): number | null {
  if (!birth) return null;
  const date = new Date(birth);
  if (!Number.isFinite(date.getTime()) || date > now) return null;
  const today = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Colombo" }));
  let age = today.getFullYear() - date.getUTCFullYear();
  if (today.getMonth() < date.getUTCMonth() || (today.getMonth() === date.getUTCMonth() && today.getDate() < date.getUTCDate())) age--;
  return age >= 0 && age <= 120 ? age : null;
}

export function districtFor(city: string | null, region: string | null): string | null {
  const names = [city, region].filter(Boolean).map((value) => clean(value!));
  return ALL_SRI_LANKA_DISTRICTS.find((name) => names.some((value) => value === clean(name) || value === `${clean(name)} district`)) ||
    ALL_SRI_LANKA_TOWNS.find((place) => names.includes(clean(place.town)))?.district || null;
}

export function countryCode(value: string | null, candidates: string[]): string | null {
  if (!value) return null;
  const normalized = value.toUpperCase();
  const suffix = /\(([A-Z]{2})\)$/.exec(normalized)?.[1];
  if (suffix) return suffix;
  if (/^[A-Z]{2}$/.test(normalized)) return normalized;
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  return candidates.find((code) => clean(names.of(code) || code) === clean(value)) || null;
}

/** Age is only a constraint when the campaign narrows it below "all adults" (18–65+). */
export const isAgeRestricted = (target: AdTargeting) => target.ageMin > 18 || target.ageMax < 65;

export function matchesAudience(target: AdTargeting, viewer: AudienceSignals): boolean {
  if (!viewer.country || !target.countries.includes(viewer.country)) return false;
  if (isAgeRestricted(target) && (viewer.age === null || viewer.age < target.ageMin || viewer.age > target.ageMax)) return false;
  if (!isAgeRestricted(target) && viewer.age !== null && viewer.age < target.ageMin) return false;
  if (!target.devices.includes(viewer.device as "MOBILE" | "DESKTOP" | "TABLET")) return false;
  const languageRestricted = !["si", "ta", "en"].every((language) => target.languages.includes(language as "si" | "ta" | "en"));
  const personal = target.gender !== "ALL" || target.interests.length > 0 || target.timeSpentTier !== "ALL" || languageRestricted;
  if (personal && !viewer.personalization) return false;
  if (languageRestricted && !viewer.languages?.some((language) => target.languages.includes(language as "si" | "ta" | "en"))) return false;
  if (target.gender !== "ALL" && viewer.gender !== target.gender) return false;
  if (viewer.country === "LK") {
    if (target.districts.length && (!viewer.district || !target.districts.includes(viewer.district))) return false;
    const localTowns = target.cities.filter((town) => !target.districts.length || ALL_SRI_LANKA_TOWNS.some((item) => item.town === town && item.district === viewer.district));
    if (localTowns.length && (!viewer.city || !localTowns.some((town) => clean(town) === clean(viewer.city!)))) return false;
    if (!target.districts.length && target.cities.length && !localTowns.length) return false;
  }
  if (!target.os.some((os) => os.toLowerCase() === "all" || clean(os) === clean(viewer.os || ""))) return false;
  if (target.interests.length) {
    const ignored = new Set(["sinhala", "lanka", "originals", "current", "street"]);
    const observed = viewer.interests.flatMap((item) => clean(item).split(" ")).filter((word) => word.length >= 4 && !ignored.has(word));
    if (!target.interests.some((interest) => clean(interest).split(" ").some((word) => observed.includes(word)))) return false;
  }
  if (target.timeSpentTier !== "ALL") {
    if (viewer.minutesPerDay === null) return false;
    const tier = viewer.minutesPerDay < 10 ? "CASUAL" : viewer.minutesPerDay < 30 ? "REGULAR" : "POWER";
    if (tier !== target.timeSpentTier) return false;
  }
  return true;
}
