import { useWinter } from "@/components/winter2027";
import { activeLocale } from "@/lib/current-language";
import { createContext, useContext } from "react";
import { useColorScheme } from "react-native";

export type ThemeMode = "system" | "light" | "dark";
export const ThemeModeContext = createContext<ThemeMode>("system");

const light = {
  bg: "#fffdf9",
  card: "#ffffff",
  text: "#281e1e",
  muted: "#6b6160",
  border: "#e4dcd5",
  primary: "#79283e",
  onPrimary: "#ffffff",
  soft: "#f8e9eb",
  danger: "#ab2835",
  onDanger: "#ffffff",
  warn: "#8a5708",
  ok: "#095631",
  gold: "#8a5708",
  goldLight: "#f5e8d0",
  hero: "#571a2e",
  heroText: "#fffdf9",
  heroMuted: "#f5dfe6",
  heroLine: "#96566b",
  sage: "#fff1d6",
};
const dark: typeof light = {
  bg: "#20151a",
  card: "#302029",
  text: "#fff6f4",
  muted: "#d3bac4",
  border: "#5b414d",
  primary: "#ffb1c5",
  onPrimary: "#440c23",
  soft: "#452c39",
  danger: "#ffa7ac",
  onDanger: "#431616",
  warn: "#f3c780",
  ok: "#97e4b6",
  gold: "#f1c474",
  goldLight: "#ffdfa7",
  hero: "#512134",
  heroText: "#fff8f3",
  heroMuted: "#f6d9e1",
  heroLine: "#986177",
  sage: "#eebc8f",
};
export type Colors = typeof light;
export function useColors(): Colors {
  const mode = useContext(ThemeModeContext);
  const system = useColorScheme();
  const winter = useWinter();
  if (winter) {
    const p = winter.palette;
    return {
      ...(winter.night ? dark : light),
      bg: p.bg, card: p.card, soft: p.chip, border: p.edge, text: p.ink,
      muted: p.muted, primary: p.accent, onPrimary: p.onAccent, hero: p.hero,
      heroLine: winter.night ? p.edge : "#bf7286", heroMuted: "#fff2dd",
    };
  }
  return (mode === "system" ? system : mode) === "dark" ? dark : light;
}
export const R = { s: 10, m: 14, l: 18 };
export const inr = (n: number | null | undefined) =>
  "₹" + Math.round(n ?? 0).toLocaleString(activeLocale());
export const dmy = (s: string | null | undefined) =>
  s
    ? new Date(s).toLocaleDateString(activeLocale(), { day: "numeric", month: "short", year: "numeric" })
    : "—";
