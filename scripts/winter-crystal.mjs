// A single vector master keeps the six branches identical on Android, iOS and the web.
// Run from the project root with node scripts/winter-crystal.mjs.
import sharp from "sharp";
import { writeFile } from "node:fs/promises";
const arm =
  "M0 0V-46 M-12 -34L0 -23L12 -34 M-9 -41L0 -33L9 -41 M-16 -27L0 -13L16 -27 M-15 -19L-8 -20L-9 -27 M9 -27L8 -20L15 -19 M-6 -10L0 -6L6 -10";
const branches = Array.from(
  { length: 6 },
  (_, i) => `<path transform="rotate(${i * 60})" d="${arm}"/>`,
).join("");
const svg = `<svg width="192" height="192" viewBox="-50 -50 100 100" xmlns="http://www.w3.org/2000/svg"><g fill="none" stroke-linejoin="round" stroke-linecap="round" stroke="#8bbfea" stroke-width="5" opacity=".46">${branches}</g><g fill="none" stroke-linejoin="round" stroke-linecap="round" stroke="#f8fdff" stroke-width="3.45">${branches}</g><circle r="5" fill="#fff"/></svg>`;
const sprite = await sharp(Buffer.from(svg)).png().toBuffer();
await writeFile("public/season27/crystal.png", sprite);
for (const app of ["mobile", "landlord"])
  await writeFile(app + "/src/components/winter2027/crystal.png", sprite);
