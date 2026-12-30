// All three build roots carry this module. scripts/sync-season.mjs keeps them identical.
import { APP_TIMER, GATE, GREETING_END, LAUNCH, START, WINTER_END, phase } from "./timeline";
export const DECORATE = true;
export const DAY_START = 6,
  DAY_END = 18;
const mono = () => globalThis.performance?.now?.() ?? Date.now();
export function createClock(wall = Date.now, elapsed = mono) {
  let sample = wall(),
    tick = elapsed(),
    synced = false,
    serial = 0;
  const now = () => (synced ? sample + (elapsed() - tick) : wall());
  async function sync(url: string) {
    const run = ++serial,
      start = elapsed(),
      control = new AbortController();
    const timeout = setTimeout(() => control.abort(), 2600);
    try {
      const response = await fetch(url, { cache: "no-store", signal: control.signal });
      const value = Number(response.headers.get("x-rentalos-time"));
      const t = elapsed();
      if (response.ok && value > 1700000000000 && t - start < 2600 && serial === run) {
        tick = t;
        sample = value + (t - start) / 2;
        synced = true;
      }
    } catch {
      /* Retain the last monotonic sample, or use device time offline. */
    } finally {
      clearTimeout(timeout);
    }
  }
  return { now, sync };
}
export const clock = createClock(() => Date.now());
export function period(now: number) {
  const s = phase(now);
  const hour = new Date(now + 19800000).getUTCHours();
  return {
    active: now >= START,
    day: hour >= DAY_START && hour < DAY_END,
    winter: DECORATE && s.winter,
    greeting: DECORATE && s.greeting,
    gate: DECORATE && s.web.lockLanding,
    regional: now >= LAUNCH,
    timer: DECORATE && now >= APP_TIMER && now < LAUNCH,
  };
}
export function nextWake(now: number) {
  const hour = 3600000;
  const aligned = hour - ((now + 19800000) % hour);
  const next = [START, APP_TIMER, GATE, LAUNCH, GREETING_END, WINTER_END].find((x) => x > now);
  return Math.max(1, Math.min(aligned, next ? next - now : Infinity));
}
