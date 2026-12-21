import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/** Public city landing-page data (server-rendered so crawlers see real listings). */
export const getCityPage = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ slug: z.string().trim().min(1).max(60) }).parse(d))
  .handler(async ({ data }) => {
    const { loadCityPage } = await import("./city-listing.server");
    try {
      return { page: await loadCityPage(data.slug) };
    } catch (e) {
      console.error("[city-page] failed:", e instanceof Error ? e.message : e);
      return { page: null };
    }
  });

/** City status for the homepage. An unavailable database must not label a live city as upcoming. */
export const getAvailableRentalCities = createServerFn({ method: "GET" }).handler(async () => {
  const { publicClient } = await import("./city-listing.server");
  const { slugifyCity } = await import("./cities");
  const client = publicClient();
  const cities = new Set<string>();
  const pageSize = 250;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await client
      .from("rooms")
      .select("properties!inner(myr_city,city)")
      .eq("is_public", true)
      .eq("myr_available", true)
      .eq("properties.is_public_listing", true)
      .order("id")
      .range(from, from + pageSize - 1);
    if (error) throw new Error("City availability could not be loaded.");
    for (const room of data ?? []) {
      const city = room.properties?.myr_city || room.properties?.city;
      if (city?.trim()) cities.add(slugifyCity(city));
    }
    if (!data || data.length < pageSize) return [...cities];
  }
});
