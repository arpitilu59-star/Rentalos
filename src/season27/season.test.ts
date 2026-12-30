import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createClock, nextWake, period } from "./clock";
import {
  START,
  APP_TIMER,
  GATE,
  LAUNCH,
  GREETING_END,
  WINTER_END,
  appMoment,
  phase,
  webMoment,
} from "./timeline";
import { season } from "../../mobile/src/components/winter2027/calendar";
describe("winter 2027", () => {
  it("wakes exactly on the IST boundaries independent of OS timezone", () => {
    for (const deadline of [START, APP_TIMER, GATE, LAUNCH, GREETING_END, WINTER_END])
      expect(nextWake(deadline - 17)).toBe(17);
    expect(phase(APP_TIMER).app.clock).toEqual("06:00");
    expect(phase(GATE - 1000).web.ornamentClock).toEqual("00:00:05:01");
    expect(phase(GATE).web).toMatchObject({
      ornamentClock: null,
      lockLanding: true,
      curtainClock: "05:00",
    });
    expect(phase(GATE + 150000).web.curtainClock).toBe("02:30");
    for (let n = 5; n > 0; n--) {
      const t = phase(LAUNCH - n * 1000 + 15);
      expect(t.web.curtainClock).toBe("00:0" + n);
      expect(t.app.clock).toBe(t.web.curtainClock);
    }
    expect(period(LAUNCH)).toMatchObject({
      gate: false,
      regional: true,
      greeting: true,
      timer: false,
    });
    expect(period(LAUNCH + 21600000).day).toBe(true);
    expect(period(LAUNCH + 64800000).day).toBe(false);
    expect(period(GREETING_END)).toMatchObject({ greeting: false, winter: true });
    expect(period(WINTER_END)).toMatchObject({ regional: true, winter: false });
  });
  it("does not replay or steal focus from other screens", () => {
    expect(webMoment(LAUNCH, true, false)).toBe("live");
    expect(webMoment(LAUNCH, false, false)).toBe("welcome");
    expect(webMoment(LAUNCH + 7000, true, true)).toBe("none");
    expect(phase(APP_TIMER - 1).app.copy).toBeNull();
    expect(phase(LAUNCH - 1).app.copy).toBe("New Year in");
    expect(phase(LAUNCH).app.copy).toBe("Happy New Year 2027");
    expect(appMoment(LAUNCH, true, true, null)).toBe("none");
    expect(appMoment(LAUNCH, false, true, false)).toBe("none");
    expect(appMoment(LAUNCH, true, true, false)).toBe("live");
    expect(appMoment(LAUNCH + 6000, true, true, false)).toBe("welcome");
    expect(appMoment(LAUNCH, true, true, true)).toBe("none");
    expect(appMoment(GREETING_END, true, true, false)).toBe("none");
    expect(season(APP_TIMER)).toMatchObject({ timer: true, stage: "eve" });
    expect(season(GREETING_END).stage).toBe("winter");
    expect(season(WINTER_END).stage).toBe("off");
  });
  it("uses a monotonic sample and keeps it during outages", async () => {
    let wall = GATE,
      elapsed = 0;
    const t = createClock(
      () => wall,
      () => elapsed,
    );
    const fetcher = vi.fn().mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch", fetcher);
    try {
      await t.sync("/api/ready");
      expect(t.now()).toBe(wall);
      fetcher.mockImplementationOnce(async () => {
        elapsed = 100;
        return new Response(null, { headers: { "x-rentalos-time": String(LAUNCH) } });
      });
      await t.sync("/api/ready");
      elapsed += 200;
      wall -= 1000000;
      await t.sync("/api/ready");
      expect(t.now()).toBe(LAUNCH + 250);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("keeps both independent app bundles synchronized", () => {
    const source = (f: string) => readFileSync(f, "utf8").replaceAll("\r", "");
    for (const file of ["clock.ts", "timeline.ts", "calendar.ts", "index.tsx", "FilmSound.tsx"]) {
      const local = (a: string) => source(a + "/src/components/winter2027/" + file);
      expect(local("mobile")).toBe(local("landlord"));
      if (["clock.ts", "timeline.ts"].includes(file))
        expect(local("mobile")).toBe(source("src/season27/" + file));
    }
  });
});
