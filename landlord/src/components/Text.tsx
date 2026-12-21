import React, { createContext, useContext } from "react";
import { StyleSheet } from "react-native";
import { useFonts } from "expo-font";

const FontsReady = createContext(false);
export function EditorialType({ children }: {children: React.ReactNode}) {
  const [loaded] = useFonts({
    RentalBody: require("../../assets/editorial/DMSans_400Regular.ttf"),
    RentalBold: require("../../assets/editorial/DMSans_700Bold.ttf"),
    RentalTitle: require("../../assets/editorial/Lora_400Regular.ttf"),
  });
  return <FontsReady.Provider value={loaded}>{children}</FontsReady.Provider>;
}
import { Text as RNText, TextInput as RNTextInput, type TextProps, type TextInputProps } from "react-native";
import { translateLoose, useLang, type Lang } from "@/lib/i18n";

const tr = (children: React.ReactNode, lang: Lang): React.ReactNode => {
  if (typeof children === "string") return translateLoose(children, lang);
  if (Array.isArray(children)) return children.map((c) => (typeof c === "string" ? translateLoose(c, lang) : c));
  return children;
};

/** Drop-in <Text> that shows the user's chosen language (looks the text up in strings.ts). */
export function Text({ children, verbatim, editorial, ...rest }: TextProps & { verbatim?: boolean; editorial?: boolean }) {
  const { lang, rtl } = useLang();
  const ready = useContext(FontsReady);
  const base = StyleSheet.flatten(rest.style);
  const bold = base?.fontWeight === "bold" || Number(base?.fontWeight) >= 600;
  const face = editorial ? "RentalTitle" : bold ? "RentalBold" : "RentalBody";
  const custom = ready && !base?.fontFamily && !rtl && base?.fontStyle !== "italic"
    ? { fontFamily: face, fontWeight: "normal" as const } : null;
  return <RNText {...rest} style={[{ writingDirection: rtl ? "rtl" : "ltr" }, rest.style, custom]}>{verbatim ? children : tr(children, lang)}</RNText>;
}

export const TextInput = React.forwardRef<RNTextInput, TextInputProps>(function TextInput({ placeholder, ...rest }, ref) {
  const { lang } = useLang();
  return <RNTextInput ref={ref} placeholder={placeholder ? translateLoose(placeholder, lang) : placeholder} {...rest} />;
});
