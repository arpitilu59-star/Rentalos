import { activeLocale } from "@/lib/current-language";
import { createContext, useContext } from "react";
import { useColorScheme } from "react-native";

export type ThemeMode = "system" | "light" | "dark";
export const ThemeModeContext = createContext<ThemeMode>("system");

const light = {
  bg: "#faf5e9",
  card: "#fffdf6",
  text: "#123b29",
  muted: "#566656",
  border: "#d8ddc9",
  primary: "#095631",
  onPrimary: "#fffdf3",
  soft: "#e7eed9",
  danger: "#ac3938",
  onDanger: "#ffffff",
  warn: "#895411",
  ok: "#22643c",
  gold: "#835821",
  goldLight: "#eacc94",
  hero: "#103e2c",
  heroText: "#fff9e9",
  heroMuted: "#dae6cd",
  heroLine: "#51705a",
  sage: "#c4d6a6",
};
const dark: typeof light = {
  bg: "#101b15",
  card: "#1b2b21",
  text: "#f2f1dc",
  muted: "#b6c5ac",
  border: "#394e3d",
  primary: "#b4d69d",
  onPrimary: "#11351f",
  soft: "#2a4030",
  danger: "#ffaaa1",
  onDanger: "#431616",
  warn: "#f0c27d",
  ok: "#a3d8a5",
  gold: "#dfc08a",
  goldLight: "#eed3a0",
  hero: "#214936",
  heroText: "#fbf6e5",
  heroMuted: "#d2e1c7",
  heroLine: "#587962",
  sage: "#a6c58e",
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
