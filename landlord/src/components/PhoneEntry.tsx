import React, { useEffect, useState } from "react";
import { Image, ScrollView, View } from "react-native";
import { Text, TextInput } from "@/components/Text";
import { Button, ErrorText } from "@/components/ui";
import { LangPicker } from "@/components/LangPicker";
import { supabase } from "@/lib/supabase";
import { WEB } from "@/lib/api";
import { useColors } from "@/theme";

export function PhoneEntry({ legacy }: { legacy: React.ReactNode }) {
  const c = useColors();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [fallback, setFallback] = useState(false);
  const [number, setNumber] = useState("");
  const [sent, setSent] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    const ac = new AbortController();
    const timeout = setTimeout(() => { ac.abort(); setEnabled(false); }, 5000);
    fetch(WEB + "/api/auth/whatsapp/status", { signal: ac.signal })
      .then((r) => r.json())
      .then((v) => setEnabled(v.available === true))
      .catch(() => {
        if (!ac.signal.aborted) setEnabled(false);
      })
      .finally(() => clearTimeout(timeout));
    return () => { clearTimeout(timeout); ac.abort(); };
  }, []);
  if (fallback && !enabled) return <>{legacy}</>;
  const input = {
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.card,
    color: c.text,
    borderRadius: 14,
    padding: 14,
    fontSize: 16,
  };
  async function submit() {
    if (!enabled || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (!sent) {
        const digits = number.trim().replace(/[\s()-]/g, "");
        const phone = /^\d{10}$/.test(digits) ? "+91" + digits : digits;
        if (!/^\+[1-9]\d{7,14}$/.test(phone))
          throw new Error("Enter your number with country code.");
        const { error } = await supabase.auth.signInWithOtp({
          phone,
          options: { channel: "sms", data: { intended_role: "landlord" } },
        });
        if (error) throw error;
        setSent(phone);
      } else {
        const { error } = await supabase.auth.verifyOtp({ phone: sent, token: code, type: "sms" });
        if (error) throw error;

      }
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        flexGrow: 1,
        justifyContent: "center",
        gap: 14,
        padding: 24,
        backgroundColor: c.bg,
      }}
    >
      <View style={{ flexDirection: "row", backgroundColor: c.hero, borderRadius: 24, overflow: "hidden" }}>
        <View style={{ flex: 1.35, padding: 18, gap: 14, justifyContent: "space-between" }}>
          <Image source={require("../../assets/icon.png")} accessible={false} resizeMode="contain"
            style={{ width: 44, height: 44, borderRadius: 12 }} />
          <Text accessibilityRole="header" style={{ color: c.heroText, fontSize: 27, lineHeight: 32, fontWeight: "800", letterSpacing: -0.7 }}>
            RentalOS Partner
          </Text>
        </View>
        <Image accessible={false} source={require("../../assets/room-interior.jpg")} resizeMode="cover"
          style={{ flex: 1, width: undefined, height: undefined, alignSelf: "stretch", minHeight: 132 }} />
      </View>
      <Text accessibilityRole="header" style={{ color: c.text, fontSize: 23, fontWeight: "700", letterSpacing: -0.45 }}>
        Sign in or create an account
      </Text>
      <LangPicker />
      <Text style={{ color: c.text }}>WhatsApp mobile number</Text>
      <TextInput
        style={input}
        value={number}
        onChangeText={setNumber}
        editable={!sent}
        autoComplete="tel"
        keyboardType="phone-pad"
        placeholder="+91 98765 43210"
        placeholderTextColor={c.muted}
      />
      {!!sent && (
        <View style={{ gap: 10 }}>
          <Text style={{ color: c.text }}>Enter the six-digit WhatsApp code</Text>
          <TextInput
            style={input}
            value={code}
            onChangeText={setCode}
            maxLength={6}
            autoComplete="one-time-code"
            keyboardType="number-pad"
          />
          <Button
            kind="ghost"
            title="Change number or request a new code"
            disabled={busy}
            onPress={() => {
              setSent("");
              setCode("");
              setError(null);
            }}
          />
        </View>
      )}
      <ErrorText error={error} />
      <Button
        title={sent ? "Verify and continue" : "Send WhatsApp code"}
        disabled={!enabled || (!!sent && code.length !== 6)}
        busy={busy}
        onPress={submit}
      />
      {enabled === false && (
        <>
          <Text style={{ color: c.muted }}>
            WhatsApp sign-in is coming soon. You can use email today.
          </Text>
          <Button kind="ghost" title="Continue with email" onPress={() => setFallback(true)} />
        </>
      )}
    </ScrollView>
  );
}
