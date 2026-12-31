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
  const { loadCityCounts } = await import("./city-listing.server");
  const { rankedCities } = await import("./city-cache.server");
  return rankedCities(await loadCityCounts()).map((row) => row.slug);
});

export const getPostcard = createServerFn({ method: "GET" })
  .validator((d) => z.object({slug:z.string().max(60).regex(/^[a-z0-9-]+$/)}).parse(d))
  .handler(async ({data})=>{
    const {loadPostcard}=await import("./city-listing.server");
    return loadPostcard(data.slug);
  });
