import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = new URL("../", import.meta.url);
for (const app of ["mobile","landlord"]) {
  mkdirSync(new URL(`${app}/src/i18n/`,root),{recursive:true});
  mkdirSync(new URL(`${app}/src/i18n/packs/`,root),{recursive:true});
  const types = readFileSync(new URL("src/lib/property-types.ts",root),"utf8");
  const destTypes = new URL(app+"/src/lib/property-types.ts",root);
  if (process.argv.includes("--check")) { if (readFileSync(destTypes,"utf8") !== types) throw new Error("Sync property types"); }
  else writeFileSync(destTypes,types);
  const packs = readdirSync(new URL("shared/i18n/packs/",root)).map(name => "packs/" + name);
  for (const file of ["catalog.ts","core.ts","strings.ts","translate.ts","language-packs.ts",...packs]) {
    const source = readFileSync(new URL(`shared/i18n/${file}`,root),"utf8");
    const dest = new URL(`${app}/src/i18n/${file}`,root);
    if (process.argv.includes("--check")) { if (readFileSync(dest,"utf8") !== source) throw new Error(`Run node scripts/sync-locales.mjs: ${fileURLToPath(dest)}`); }
    else writeFileSync(dest,source);
  }
}
console.log("Both apps share the same locale catalogs.");
