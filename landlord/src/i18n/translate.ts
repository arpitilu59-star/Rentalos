import { getOfflinePack } from "./language-packs";
import { STRINGS } from "./strings";
import { CORE } from "./core";
export type { Lang } from "./catalog";
const hindiByEnglish = new Map(Object.values(STRINGS).flatMap(([en, hi]) => en ? [[en, hi] as const] : []));
function entry(src: string) {
  return Object.prototype.hasOwnProperty.call(STRINGS, src) ? STRINGS[src] : undefined;
}
export function translate(
  src: string,
  lang: string,
  vars?: Record<string, string | number>,
): string {
  const original = entry(src);
  const en = original?.[0] ?? src;
  let out =
    lang === "hinglish"
      ? src
      : lang === "en"
        ? en
        : (CORE[lang]?.[src] ??
          CORE[lang]?.[en] ??
          (lang === "hi" ? (original?.[1] ?? hindiByEnglish.get(en)) : undefined) ??
          getOfflinePack(lang)?.[en] ??
          en);
  if (typeof out !== "string") out = en;
  if (vars)
    out = out.replace(/\{(\w+)\}/g, (_, key) => (key in vars ? String(vars[key]) : `{${key}}`));
  return out;
}
export function translateLoose(src: string, lang: string): string {
  if (lang === "hinglish") return src;
  if (entry(src) || CORE[lang]?.[src]) return translate(src, lang);
  const parts = /^(\s*)([\s\S]*?)(\s*)$/.exec(src);
  return parts?.[2] ? parts[1] + translate(parts[2], lang) + parts[3] : src;
}
