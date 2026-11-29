import { STRINGS } from "./strings";
import { CORE } from "./core";
export type { Lang } from "./catalog";
export function translate(
  src: string,
  lang: string,
  vars?: Record<string, string | number>,
): string {
  const original = STRINGS[src];
  const en = original?.[0] ?? src;
  let out =
    lang === "hinglish"
      ? src
      : lang === "en"
        ? en
        : (CORE[lang]?.[src] ??
          CORE[lang]?.[en] ??
          (lang === "hi" ? original?.[1] : undefined) ??
          en);
  if (vars)
    out = out.replace(/\{(\w+)\}/g, (_, key) => (key in vars ? String(vars[key]) : `{${key}}`));
  return out;
}
export function translateLoose(src: string, lang: string): string {
  if (lang === "hinglish") return src;
  if (STRINGS[src] || CORE[lang]?.[src]) return translate(src, lang);
  const parts = /^(\s*)(.*?)(\s*)$/s.exec(src);
  return parts?.[2] ? parts[1] + translate(parts[2], lang) + parts[3] : src;
}
