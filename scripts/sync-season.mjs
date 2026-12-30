// Metro and EAS package these independent app directories. Keep a single source.
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
const apps = ["mobile", "landlord"].map((dir) => root + dir + "/src/components/winter2027/");
for (const dir of apps) {
  mkdirSync(dir, { recursive: true });
  for (const name of ["clock.ts", "timeline.ts"])
    copyFileSync(root + "src/season27/" + name, dir + name);
}
for (const name of readdirSync(apps[0])) {
  if (
    /^((?:index|FilmSound)\.tsx|(?:hello|key)\.m4a|roof\.webp|calendar\.ts|(?:partner|tenant)(?:Day|Night)\.jpg|(?:cap|crystal|RentalOS-Key)\.png)$/.test(
      name,
    )
  )
    copyFileSync(apps[0] + name, apps[1] + name);
}
