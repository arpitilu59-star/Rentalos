import { Brand } from "@/components/Brand";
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
  const [channel,setChannel]=useState<"sms"|"whatsapp">("sms");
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
      .then((v) => {setChannel(v.channel==="whatsapp"?"whatsapp":"sms");setEnabled(v.available === true)})
      .catch(() => {
        if (!ac.signal.aborted) setEnabled(false);
      })
      .finally(() => clearTimeout(timeout));
    return () => { clearTimeout(timeout); ac.abort(); };
  }, []);
  if (fallback || enabled === false) return <>{legacy}</>;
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
          options: { channel, data: { intended_role: "landlord" } },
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
      <Brand />
      <Image source={require("../../assets/editorial/home.webp")} accessible={false}
        resizeMode="cover" style={{ width: "100%", height: sent ? 84 : 126, borderRadius: 18 }} />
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
      {enabled === null && (
        <>
          <Button kind="ghost" title="Continue with email" onPress={() => setFallback(true)} />
        </>
      )}
    </ScrollView>
  );
}
