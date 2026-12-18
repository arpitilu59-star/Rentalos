// Import an offline translation run into the two standalone native projects.
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { createRequire } from "node:module";

const source = process.argv[2];
if (!source) throw new Error("Provide a directory of language-code JSON dictionaries.");
const root = new URL("../shared/i18n/",import.meta.url);
const require = createRequire(import.meta.url);
function catalog(file, symbol) {
  const source = readFileSync(new URL(file, root), "utf8");
  const commonjs = ts.transpileModule(source, { compilerOptions: {module: ts.ModuleKind.CommonJS} }).outputText;
  const exports = {};
  new Function("exports", "require", commonjs)(exports,require);
  return exports[symbol];
}
const strings = catalog("strings.ts","STRINGS");
const core = catalog("core.ts","CORE");
const langs = new Set(catalog("catalog.ts","LANGUAGE_CODES"));
const all = new Set(Object.entries(strings).map(([key,[en]]) => en || key));
for (const map of Object.values(core)) for (const key of Object.keys(map)) all.add(key);
const names = [...all].sort();
const output = new URL("packs/", root);
mkdirSync(output,{recursive:true});
const placeholders = text => (text.match(/\{\w+\}/g) ?? []).sort().join("|");
const digits = text => [...text.normalize("NFKC")].filter(c => /\p{Nd}/u.test(c)).map(c => {
  let cp = c.codePointAt(0), zero = cp;
  while (zero > 0 && /\p{Nd}/u.test(String.fromCodePoint(zero-1))) zero--;
  return (cp-zero)%10;
}).join("");
const brand = new Set(["Rentalos","RentalOS","RentalOS Partner","WhatsApp","UPI","IST","PAN","GSTIN","WiFi","PDF","KYC"]);
// Financial and navigation text must never degrade to punctuation or stray model metadata.
const codes = [];
let fallbacks = 0;
for (const filename of readdirSync(source).sort()) {
  const lang = filename.replace(/\.json$/,"");
  if (!langs.has(lang) || !filename.endsWith(".json")) continue;
  const sourcePack = JSON.parse(readFileSync(path.join(source,filename),"utf8"));
  const entries = {};
  for (const key of names) {
    if (brand.has(key) || /support@rentalos\.in|https?:\/\//i.test(key)) {
      entries[key] = key === "Rentalos" ? "RentalOS" : key;
      continue;
    }
    // Remove accelerator markers from translated desktop labels, never source variables.
    const raw = core[lang]?.[key] ?? sourcePack[key];
    const value = typeof raw === "string" ? raw
      .replace(/^\s*_(?=\p{L})/u, "")
      .replace(/\s*\(_[a-z]\)/ig, "")
      .replace(/([^\x00-\x7f])(?:Name|Comment)(?=\s|$)/gu, "$1") : raw;
    // The Sindhi conjunction is U+06FD, a symbol rather than a Unicode letter.
    if (lang === "sd" && key === "and" && value === "\u06fd") {
      entries[key] = value;
      continue;
    }
    if (typeof value !== "string" || !value.trim() || placeholders(value)!==placeholders(key) ||
        (/[a-z]/i.test(key.replace(/\{\w+\}/g,"")) && !/\p{L}/u.test(value.replace(/\{\w+\}/g,""))) ||
        /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffd]/u.test(value) ||
        digits(value)!==digits(key) ||
        ["₹","RentalOS","WhatsApp","OTP","UPI","IFSC","GSTIN","KYC","PDF","PAN","PIN"].some(mark =>
          key.includes(mark) && value.split(mark).length !== key.split(mark).length) ||
        /unit[- ]format|unit description in lists|QMessageBox|%\s*\d+|<unk>|<2[a-z]+>|https?:\/\//i.test(value) || /(\S{3,})(?:\s+\1){5,}/iu.test(value)) {
      fallbacks++;
      continue;
    }
    entries[key] = value;
  }
  writeFileSync(new URL(filename,output),JSON.stringify(entries)+"\n");
  codes.push(lang);
}
if (!codes.length) throw new Error("No matching language dictionaries found.");
const loader = new URL("language-packs.ts",root);
const current = readFileSync(loader,"utf8");
// A partial import must not unregister the other dictionaries already on disk.
const available = readdirSync(output)
  .filter(file => file.endsWith(".json"))
  .map(file => file.slice(0, -5))
  .filter(code => langs.has(code))
  .sort();
const newline = current.includes("\r\n") ? "\r\n" : "\n";
const block = /(^const loaders: Record<string, \(\) => Pack> = \{\r?\n)[\s\S]*?(\r?\n\};)/m;
if (!block.test(current)) throw new Error("Could not update the offline language registry.");
const lines = available.map(code => '  "'+code+'": () => require("./packs/'+code+'.json"),').join(newline);
writeFileSync(loader, current.replace(block, (_, start, end) => start + lines + end));
console.log(codes.length+" language packs, "+names.length+" interface keys, "+fallbacks+" entries kept on the source fallback.");
