import { hasOfflinePack as tenantPack } from "../../../mobile/src/i18n/language-packs";
import { hasOfflinePack as partnerPack } from "../../../landlord/src/i18n/language-packs";
import { readFileSync, readdirSync } from "node:fs";
import { expect, it } from "vitest";
import { CORE } from "../../../shared/i18n/core";
import { LANGS } from "../../../shared/i18n/catalog";
import { STRINGS } from "../../../shared/i18n/strings";
import { translate as tenant } from "../../../mobile/src/lib/translate";
import { translate as partner } from "../../../landlord/src/lib/translate";

const source = "shared/i18n/packs";
const keys = new Set(Object.entries(STRINGS).map(([key, [en]]) => en || key));
for (const row of Object.values(CORE)) for (const key of Object.keys(row)) keys.add(key);
const dictionaries = readdirSync(source).filter(f => f.endsWith(".json"));
const required = "as bn brx doi gu kn ks kok mai ml mni mr ne or pa sa sat sd ta te ur bh".split(" ");

function variables(text: string) {
  return (text.match(/\{\w+\}/g) || []).sort().join("|");
}
function digits(text: string) {
  return [...text.normalize("NFKC")].filter(c => /\p{Nd}/u.test(c)).map(c => {
    const cp = c.codePointAt(0)!;
    let start = cp;
    while (start > 0 && /\p{Nd}/u.test(String.fromCodePoint(start - 1))) start--;
    return (cp - start) % 10;
  }).join("");
}

it("ships the same translations in both standalone apps and protects amounts and substitutions", () => {
  const errors: string[] = [];
  const marks = ["₹","RentalOS","WhatsApp","UPI","OTP","IFSC","PDF","GSTIN","PAN","PIN","KYC"];
  for (const file of dictionaries) {
    const code = file.slice(0,-5);
    expect(LANGS.some(([lang]) => lang === code)).toBe(true);
    const raw = readFileSync(source + "/" + file, "utf8").trim();
    for (const app of ["mobile", "landlord"]) {
      const copy = readFileSync(app + "/src/i18n/packs/" + file, "utf8").trim();
      if (copy !== raw) errors.push(app + ": " + file);
    }
    const dict: Record<string,string> = JSON.parse(raw);
    for (const [key, value] of Object.entries(dict)) {
      if (!value.trim() || !keys.has(key) || variables(key) !== variables(value) ||
        digits(key) !== digits(value) || /unit-format|unit description in lists|<unk>|<2[a-z]+>|%\s*\d|\ufffd/i.test(value) ||
        marks.some(m => key.includes(m) && key.split(m).length !== value.split(m).length))
        errors.push(code + ": " + key);
    }
  }
  expect(errors.slice(0, 20)).toEqual([]);
}, 30000);

it("registers every shipped dictionary for offline selection in both apps", () => {
  for (const file of dictionaries) {
    const code = file.slice(0, -5);
    expect(tenantPack(code), "Tenant " + code).toBe(true);
    expect(partnerPack(code), "Partner " + code).toBe(true);
  }
  expect(tenantPack("tw") && partnerPack("tw")).toBe(true);
  expect(tenantPack("unknown") || partnerPack("unknown")).toBe(false);
});

it("includes every current source label in the supported Indian language packs", () => {
  const missing: string[] = [];
  for (const code of required) {
    const dict = JSON.parse(readFileSync(source + "/" + code + ".json", "utf8"));
    for (const key of keys) if (!Object.hasOwn(dict, key)) missing.push(code + ": " + key);
  }
  expect(missing.slice(0,20)).toEqual([]);
});

it("uses rental terminology when switching languages without altering tenant names", () => {
  for (const translate of [tenant, partner]) {
    expect(translate("Tenant", "bn")).toBe("ভাড়াটিয়া");
    expect(translate("Sign in or create an account", "mr")).toBe("साइन इन करा किंवा खाते तयार करा");
    expect(translate("Send WhatsApp code", "kn")).toBe("WhatsApp ಕೋಡ್ ಕಳುಹಿಸಿ");
    expect(translate("Tenant", "mr")).toBe("भाडेकरू");
    expect(translate("Electricity rate (₹ / unit)", "kn")).toBe("ವಿದ್ಯುತ್ ದರ (₹ / ಯೂನಿಟ್)");
    expect(translate("Monthly rent", "ta")).toBe("மாத வாடகை");
    expect(translate("Tenant", "hi")).toBe("किरायेदार");
    expect(translate("Owner: {t}", "hi", { t: "Asha" })).toBe("मकान मालिक: Asha");
    expect(translate("Tenant", "en")).toBe("Tenant");
    expect(translate("Tenant", "bn")).toBe("ভাড়াটিয়া");
  }
});
