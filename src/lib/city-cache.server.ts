import { cityFromSlug, slugifyCity } from "./cities";

type CityCount = { city_name: string; room_count: number };

// Only aggregate public city counts. Never store sessions, private data or signed URLs.
export function publicCityCache(fetchRows: () => Promise<CityCount[]>) {
  let pending: Promise<CityCount[]> | undefined;
  let expires = 0;
  let cached: CityCount[] | undefined;
  return async () => {
    if (cached && Date.now() < expires) return cached;
    if (!pending) {
      pending = fetchRows()
        .then((rows) => {
          cached = rows;
          expires = Date.now() + 30000;
          return rows;
        })
        .finally(() => {
          pending = undefined;
        });
    }
    return pending;
  };
}

export function rankedCities(rows: CityCount[]) {
  const counts = new Map<string, number>();
  for (const { city_name, room_count } of rows) {
    const slug = slugifyCity(city_name);
    if (slug) counts.set(slug, (counts.get(slug) ?? 0) + Number(room_count));
  }
  return [...counts]
    .map(([slug, count]) => ({ slug, name: cityFromSlug(slug) ?? slug, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
