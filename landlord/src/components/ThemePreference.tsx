import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { Appearance, Pressable, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Text } from "@/components/Text";
import { ThemeModeContext, useColors, type ThemeMode } from "@/theme";

const choices = { system: "Device theme", light: "Light", dark: "Dark" } as const;
type Mode = ThemeMode;
const key = "rentalos.theme";
const ThemeContext = createContext<{ mode: Mode; select: (value: Mode) => void }>({ mode: "system", select: () => {} });

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<Mode>("system");
  const changed = useRef(false);
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(key).then(saved => {
      if (active && !changed.current && (saved === "dark" || saved === "light")) {
        Appearance.setColorScheme(saved);
        setMode(saved);
      }
    }).catch(() => {});
    return () => { active = false; };
  }, []);
  function select(value: Mode) {
    changed.current = true;
    Appearance.setColorScheme(value === "system" ? "unspecified" : value);
    setMode(value);
    void AsyncStorage.setItem(key, value).catch(() => {});
  }
  return <ThemeModeContext.Provider value={mode}><ThemeContext.Provider value={{ mode, select }}>{children}</ThemeContext.Provider></ThemeModeContext.Provider>;
}

export function ThemePicker() {
  const { mode, select } = useContext(ThemeContext);
  const c = useColors();
  return <View style={{ gap: 8 }}>
    <Text style={{ color: c.text, fontWeight: "700" }}>Appearance</Text>
    <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {(Object.keys(choices) as Mode[]).map(value => <Pressable key={value}
        accessibilityRole="radio" accessibilityState={{ checked: mode === value }} onPress={() => select(value)}
        style={{ paddingHorizontal: 14, minHeight: 44, justifyContent: "center", borderRadius: 12, borderWidth: 1,
          borderColor: mode === value ? c.primary : c.border, backgroundColor: mode === value ? c.primary : c.card }}>
        <Text style={{ color: mode === value ? c.onPrimary : c.text }}>{choices[value]}</Text>
      </Pressable>)}
    </View>
  </View>;
}
