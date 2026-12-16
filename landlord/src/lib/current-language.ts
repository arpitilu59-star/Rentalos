import { localeFor } from "../i18n/catalog";

let current = "en";
export const activeLanguage = () => current;
export const activeLocale = () => current === "en" || current === "hinglish" ? "en-IN" : localeFor(current);
export function setActiveLanguage(value: string) {
  current = value;
}
