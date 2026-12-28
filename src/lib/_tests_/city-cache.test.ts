import { afterEach, describe, expect, it, vi } from "vitest";
import { publicCityCache, rankedCities } from "../city-cache.server";
afterEach(() => {
  vi.useRealTimers();
});

describe("public city counts", () => {
  it("coalesces concurrent reads and refreshes after 30 seconds", async () => {
    vi.useFakeTimers();
    const load = vi.fn(async () => [{ city_name: "Kota", room_count: 2 }]);
    const get = publicCityCache(load);
    const [a, b] = await Promise.all([get(), get()]);
    expect(a).toEqual(b);
    vi.advanceTimersByTime(29999);
    await get();
    expect(load).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    await get();
    expect(load).toHaveBeenCalledTimes(2);
  });
  it("never treats an outage as zero availability", async () => {
    const load = vi.fn(async () => []).mockRejectedValueOnce(new Error("offline"));
    const get = publicCityCache(load);
    await expect(get()).rejects.toThrow("offline");
    expect(await get()).toEqual([]);
    expect(load).toHaveBeenCalledTimes(2);
  });
  it("combines alternate spellings and orders by bookable rooms", () => {
    expect(
      rankedCities([
        { city_name: "KOTA", room_count: 3 },
        { city_name: "jaipur", room_count: 2 },
        { city_name: "Jaipur ", room_count: 4 },
        { city_name: " ", room_count: 6 },
      ]),
    ).toEqual([
      { slug: "jaipur", name: "Jaipur", count: 6 },
      { slug: "kota", name: "Kota", count: 3 },
    ]);
  });
});
