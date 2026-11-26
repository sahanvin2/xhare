import assert from "node:assert/strict";
import test from "node:test";
import { adTargetingSchema } from "./advertising.types";
import { ageAt, districtFor, matchesAudience, type AudienceSignals } from "./audience-targeting";
import { calculateGiftSplit } from "../wallet/wallet.service";

const viewer: AudienceSignals = { country: "LK", district: "Kegalle", city: "Rambukkana", age: 30,
  gender: "FEMALE", device: "MOBILE", os: "Android", interests: ["Gaming"], minutesPerDay: 20, personalization: true };
test("towns narrow their parent district without excluding other selected broad districts", () => {
  const target = adTargetingSchema.parse({ districts: ["Kegalle","Colombo"], cities: ["Rambukkana"], gender: "FEMALE" });
  assert.equal(matchesAudience(target, viewer), true);
  assert.equal(matchesAudience(target, { ...viewer, city: "Mawanella" }), false);
  assert.equal(matchesAudience(target, { ...viewer, district: "Colombo", city: "Nugegoda" }), true);
  assert.equal(matchesAudience(target, { ...viewer, district: null }), false);
  assert.equal(adTargetingSchema.safeParse({ districts: ["Colombo"], cities: ["Rambukkana"] }).success, false);
  assert.equal(adTargetingSchema.safeParse({ countries: ["US"], districts: ["Colombo"] }).success, false);
});
test("age, gender, device, interests, activity, and personalization are actually enforced", () => {
  const target = adTargetingSchema.parse({ ageMin: 25, ageMax: 35, gender: "FEMALE", devices: ["MOBILE"], interests: ["Gaming & Esports"], timeSpentTier: "REGULAR" });
  assert.equal(matchesAudience(target, viewer), true);
  for (const change of [{ age: 24 }, { age: null }, { gender: null }, { gender: "MALE" }, { device: "DESKTOP" },
    { interests: [] }, { minutesPerDay: null }, { minutesPerDay: 40 }, { personalization: false }]) {
    assert.equal(matchesAudience(target, { ...viewer, ...change }), false);
  }
});
test("overseas countries remain eligible without pretending they have Sri Lankan districts", () => {
  const target = adTargetingSchema.parse({ countries: ["LK","AE"], districts: ["Kegalle"], cities: ["Rambukkana"] });
  assert.equal(matchesAudience(target, { ...viewer, country: "AE", district: null, city: "Dubai" }), true);
  assert.equal(districtFor("Rambukkana", null), "Kegalle");
});

test("restricted languages use saved preferences and respect personalization", () => {
  const target = adTargetingSchema.parse({ languages: ["si"] });
  assert.equal(matchesAudience(target, { ...viewer, languages: ["si", "en"] }), true);
  assert.equal(matchesAudience(target, { ...viewer, languages: ["ta"] }), false);
  assert.equal(matchesAudience(target, viewer), false);
  assert.equal(matchesAudience(target, { ...viewer, languages: ["si"], personalization: false }), false);
});
test("age boundaries follow Sri Lanka's calendar and reject invalid birth dates", () => {
  assert.equal(ageAt("2000-11-26",new Date("2026-11-25T20:00:00Z")),26);
  assert.equal(ageAt("2000-11-27",new Date("2026-11-25T20:00:00Z")),25);
  assert.equal(ageAt("invalid"), null);
});
test("current gift accounting is 60/40 and preserves every coin", () => {
  assert.deepEqual(calculateGiftSplit(100), { creatorCoins: 60, platformCoins: 40 });
  assert.deepEqual(calculateGiftSplit(1), { creatorCoins: 0, platformCoins: 1 });
  for (const amount of [1,2,5,10,99,1000]) {
    const split = calculateGiftSplit(amount);
    assert.equal(split.creatorCoins+split.platformCoins, amount);
    assert.ok(split.creatorCoins>=0 && split.platformCoins>=0);
  }
});
