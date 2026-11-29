import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = new URL("../", import.meta.url);
for (const app of ["mobile","landlord"]) {
  mkdirSync(new URL(`${app}/src/i18n/`,root),{recursive:true});
  for (const file of ["catalog.ts","core.ts","strings.ts","translate.ts"]) {
    const source = readFileSync(new URL(`shared/i18n/${file}`,root),"utf8");
    const dest = new URL(`${app}/src/i18n/${file}`,root);
    if (process.argv.includes("--check")) { if (readFileSync(dest,"utf8") !== source) throw new Error(`Run node scripts/sync-locales.mjs: ${fileURLToPath(dest)}`); }
    else writeFileSync(dest,source);
  }
}
console.log("Both apps share the same locale catalogs.");
