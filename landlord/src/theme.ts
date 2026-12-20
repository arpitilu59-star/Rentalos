import { activeLocale } from "@/lib/current-language";
import { createContext, useContext } from "react";
import { useColorScheme } from "react-native";

export type ThemeMode = "system" | "light" | "dark";
export const ThemeModeContext = createContext<ThemeMode>("system");

const light = {
  bg: "#fffaf8",
  card: "#ffffff",
  text: "#212026",
  muted: "#665b60",
  border: "#e7dddf",
  primary: "#70233b",
  onPrimary: "#ffffff",
  soft: "#f8ebef",
  danger: "#ab2835",
  onDanger: "#ffffff",
  warn: "#8a5708",
  ok: "#095631",
  gold: "#8a5708",
  goldLight: "#ffe1a5",
  hero: "#581a32",
  heroText: "#fffaf8",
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
  return (mode === "system" ? system : mode) === "dark" ? dark : light;
}
export const R = { s: 10, m: 16, l: 24 };
export const inr = (n: number | null | undefined) =>
  "₹" + Math.round(n ?? 0).toLocaleString(activeLocale());
export const dmy = (s: string | null | undefined) =>
  s
    ? new Date(s).toLocaleDateString(activeLocale(), { day: "numeric", month: "short", year: "numeric" })
    : "—";
