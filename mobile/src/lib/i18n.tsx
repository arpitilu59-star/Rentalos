import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { setActiveLanguage } from "./current-language";
import { translate, type Lang } from "./translate";
import { isLanguage, isRTL } from "../i18n/catalog";
export type { Lang } from "./translate";
export { translate, translateLoose } from "./translate";
export { LANGS } from "../i18n/catalog";
const KEY = "rentalos_lang";
type Ctx = { lang: Lang; setLang: (lang: Lang) => void; rtl: boolean };
const LangCtx = createContext<Ctx>({ lang: "en", setLang: () => undefined, rtl: false });
export function LangProvider({ children }: { children: React.ReactNode }) {
  const [lang, setState] = useState<Lang>("en");
  const changed = React.useRef(false);
  useEffect(() => { let alive = true; AsyncStorage.getItem(KEY).then(v => { if (alive && !changed.current && v && isLanguage(v)) { setActiveLanguage(v); setState(v); } }).catch(() => undefined); return () => { alive = false; }; }, []);
  const setLang = useCallback((value: Lang) => { if (!isLanguage(value)) return; changed.current = true; setActiveLanguage(value); setState(value); void AsyncStorage.setItem(KEY, value).catch(() => undefined); }, []);
  const value = useMemo(() => ({ lang, setLang, rtl: isRTL(lang) }), [lang,setLang]);
  return <LangCtx.Provider value={value}>{children}</LangCtx.Provider>;
}
export const useLang = () => useContext(LangCtx);
export function useT() { const { lang } = useLang(); return useCallback((src: string, vars?: Record<string,string|number>) => translate(src,lang,vars),[lang]); }
