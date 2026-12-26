import { afterEach, expect, it, vi } from "vitest";
import { vacancyLoss, pgOnboarding, onboardingReply } from "../pg-owner";
import { readShortcut, questionKey } from "../whatsapp/read-shortcuts.server";
afterEach(() => {
  vi.unstubAllEnvs();
});
it("estimates rent lost per empty bed or unit", () => {
  expect(vacancyLoss(3, 6000, 15)).toBe(9000);
  expect(vacancyLoss(0, 6000, 15)).toBe(0);
  expect(vacancyLoss(1, 6000, 31)).toBe(6200);
  for (const invalid of [-1, 367, NaN, Infinity]) expect(vacancyLoss(1, 6000, invalid)).toBeNull();
});
it.each([true, false])("guides new PG owners from the actual WhatsApp link", (hi) => {
  const url = new URL(pgOnboarding(hi));
  expect(url.host).toBe("wa.me");
  expect(url.pathname).toBe("/918764121397");
  expect(onboardingReply(url.searchParams.get("text")!)).toContain(hi ? "पीजी" : "Properties");
  expect(onboardingReply("PG room 09 bill")).toBeUndefined();
});
it("remembers only private read phrases and rejects expired associations", () => {
  vi.stubEnv("REQUEST_HASH_SECRET", "fake-only");
  const phrase = "apni rehne wali janta",
    hash = questionKey("owner", phrase);
  const ctx = { kind: "teach", hash };
  expect(hash).toHaveLength(64);
  const r = readShortcut("owner", "yaad 2", [], ctx, new Date().toISOString());
  expect(r.query).toBe("Bhare hue room dikhao");
  expect(JSON.stringify(r.updated)).not.toContain(phrase);
  expect(readShortcut("owner", phrase + "?", r.updated, null).query).toBe(r.query);
  expect(readShortcut("other", phrase, r.updated, null).query).toBeUndefined();
  expect(readShortcut("owner", "yaad 3", [], ctx, "2020-01-01").expired).toBe(true);
  expect(readShortcut("owner", "forget shortcuts", r.updated, ctx).reset).toBe(true);
  expect(questionKey("owner", "Room 101 ka bill bhejo")).toBeUndefined();
});
