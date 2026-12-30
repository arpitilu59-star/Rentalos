// Pass an authoritative epoch in ms. All constants use Asia/Kolkata for this campaign.
export const START = Date.parse("2026-12-29T00:00:00+05:30");
export const LAUNCH = Date.parse("2027-01-01T00:00:00+05:30");
export const APP_TIMER = LAUNCH - 360_000;
export const GATE = LAUNCH - 300_000;
export const GREETING_END = Date.parse("2027-01-06T00:00:00+05:30");
export const WINTER_END = Date.parse("2027-01-15T00:00:00+05:30");
export const APP_STORAGE_KEY = "rentalos:2027:celebrated:v1";
const pad = (n: number) => String(n).padStart(2, "0");
export function phase(now: number) {
  const valid = Number.isFinite(now);
  const active = valid && now >= START;
  const winter = active && now < WINTER_END;
  const pre = active && now < LAUNCH;
  const gate = pre && now >= GATE;
  const greeting = active && now >= LAUNCH && now < GREETING_END;
  const seconds = pre ? Math.ceil((LAUNCH - now) / 1000) : 0;
  const h = new Date(now + 330 * 60_000).getUTCHours();
  const minuteTimer = pad(Math.floor(seconds / 60)) + ":" + pad(seconds % 60);
  return {
    day: valid && h >= 6 && h < 18,
    winter,
    greeting,
    seconds,
    web: {
      gallery: !active ? "default" : pre ? "temporary" : "regional",
      lockLanding: gate,
      curtainClock: gate ? minuteTimer : null,
      ornamentClock:
        pre && !gate
          ? [
              Math.floor(seconds / 86400),
              Math.floor(seconds / 3600) % 24,
              Math.floor(seconds / 60) % 60,
              seconds % 60,
            ]
              .map(pad)
              .join(":")
          : null,
    },
    app: {
      clock: pre && now >= APP_TIMER ? minuteTimer : null,
      copy:
        !winter || now >= GREETING_END
          ? null
          : greeting
            ? "Happy New Year 2027"
            : now >= APP_TIMER
              ? "New Year in"
              : "Welcome 2027",
    },
  } as const;
}

// Local to ONE landing visit. Inspect after the page is visible and time is resolved.
// A real reload creates new visit state. Never persist this choice across visits.
export function webMoment(now: number, wasVisibleAtGate: boolean, playedThisVisit: boolean) {
  if (playedThisVisit || !phase(now).greeting) return "none";
  return wasVisibleAtGate && now - LAUNCH < 6250 ? "live" : "welcome";
}

// Persist only when the safe Home experience actually starts. Key is independent per app.
// A null storage result means storage is still being read. Fail quietly if unavailable.
export function appMoment(
  now: number,
  safeHome: boolean,
  wasWatching: boolean,
  playedOnInstall: boolean | null,
) {
  if (!phase(now).greeting || !safeHome || playedOnInstall !== false) return "none";
  return wasWatching && now - LAUNCH < 5850 ? "live" : "welcome";
}
