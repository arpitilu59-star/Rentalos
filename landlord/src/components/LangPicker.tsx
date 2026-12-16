import React, { useState } from "react";
import { Modal, View, FlatList, Pressable, SafeAreaView } from "react-native";
import { Text as NativeText, TextInput as NativeInput } from "@/components/Text";
import { LANGS, useLang, useT } from "@/lib/i18n";
import { hasOfflinePack } from "../i18n/language-packs";
import { useColors } from "@/theme";
export function LangPicker() {
  const t = useT(); const { lang, setLang } = useLang(); const c = useColors();
  const [open, setOpen] = useState(false); const [query, setQuery] = useState("");
  const name = LANGS.find(([code]) => code === lang)?.[1] ?? lang;
  const builtIn = (code: string) => ["en","hi","hinglish"].includes(code) || hasOfflinePack(code);
  return <View style={{ gap: 8 }}><Pressable accessibilityRole="button" accessibilityLabel={t("Choose language")} onPress={() => { setQuery(""); setOpen(true); }} style={{ borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 13, backgroundColor: c.card }}><NativeText style={{ color: c.text, fontWeight: "600" }}>🌐 {name} ▾</NativeText></Pressable>{!builtIn(lang) && <NativeText style={{ color: c.muted, fontSize: 12 }}>{t("Your language preference is saved. The translation pack is pending; text currently uses English.")}</NativeText>}
    <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}><SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}><View style={{ padding: 20, gap: 14, flex: 1 }}><View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}><NativeText style={{ color: c.text, fontSize: 24, fontWeight: "700" }}>Choose language</NativeText><Pressable accessibilityRole="button" onPress={() => setOpen(false)} style={{ padding: 12 }}><NativeText style={{ color: c.primary }}>Close</NativeText></Pressable></View><NativeInput placeholder="Search language / भाषा" placeholderTextColor={c.muted} value={query} onChangeText={setQuery} autoCorrect={false} style={{ padding: 14, borderWidth: 1, borderColor: c.border, borderRadius: 12, color: c.text }}/><FlatList keyboardShouldPersistTaps="handled" data={LANGS.filter(([code,label]) => `${code} ${label}`.toLowerCase().includes(query.toLowerCase()))} keyExtractor={item => item[0]} renderItem={({ item: [code,label] }) => <Pressable accessibilityRole="radio" accessibilityState={{ checked: code === lang }} onPress={() => { setLang(code); setOpen(false); }} style={{ paddingVertical: 15, borderBottomWidth: 1, borderColor: c.border }}><NativeText style={{ color: code === lang ? c.primary : c.text, fontSize: 16 }}>{label}{code === lang ? " ✓" : ""}</NativeText><NativeText style={{ color: c.muted, fontSize: 11, marginTop: 3 }}>{builtIn(code) ? t("Built-in") : t("English fallback · pack pending")}</NativeText></Pressable>}/></View></SafeAreaView></Modal>
  </View>;
}
