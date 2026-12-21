import { readFileSync, existsSync } from "node:fs";
import { expect, it } from "vitest";
import { seo } from "../seo";
import { KNOWN_CITIES, slugifyCity } from "../cities";
import { bedSummary } from "../property-types";

const source = (file: string) => readFileSync("src/components/rental-life/" + file, "utf8");
it("preserves every public city destination in the homepage directory", () => {
  const html = source("Sections.tsx").split("export function Directory()")[1];
  const links = [...html.matchAll(/href="\/rooms-in\/([^"]+)"/g)].map((m) => m[1]);
  expect(links.sort()).toEqual(KNOWN_CITIES.map(slugifyCity).sort());
});
it("ships the local editorial images and fonts referenced by the landing page", () => {
  const files: string[] =
    ["Hero.tsx", "AppShowcase.tsx", "Sections.tsx", "preview.css", "fonts.css"]
      .map(source)
      .join("\n")
      .match(/\/rental-life\/[A-Za-z_0-9-]+\.(webp|woff)/g) ?? [];
  // The rail builds its public URLs from city slugs at runtime.
  for (const [index, city] of KNOWN_CITIES.entries()) {
    const name = slugifyCity(city) + ".webp";
    expect(existsSync("public/cities/" + name), name).toBe(true);
    if (index < 4) files.push("/rental-life/" + name);
  }
  expect(new Set(files).size).toBeGreaterThan(10);
  for (const file of files) expect(existsSync("public" + file), file).toBe(true);
});
it("keeps a single brand in titles and the correct bed count", () => {
  for (const title of ["Rent | RentalOS", "Rent | Rentalos"]) {
    expect(seo({ title, description: "Rooms" }).meta[0]).toEqual({ title });
  }
  expect(bedSummary(1, 0)).toBe("1 bed · 0 occupied · 1 available");
  expect(bedSummary(2, 1)).toBe("2 beds · 1 occupied · 1 available");
});
