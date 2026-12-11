import React, { useEffect, useState } from "react";
import { Image, ScrollView, View } from "react-native";
import { Text, TextInput } from "@/components/Text";
import { Button, ErrorText } from "@/components/ui";
import { LangPicker } from "@/components/LangPicker";
import { supabase } from "@/lib/supabase";
import { WEB } from "@/lib/api";
import { useColors } from "@/theme";
import { setClaiming } from "@/lib/auth";
import { api } from "@/lib/api";
import { useQueryClient } from "@tanstack/react-query";

export function PhoneEntry({ legacy }: { legacy: React.ReactNode }) {
  const c = useColors();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [fallback, setFallback] = useState(false);
  const [number, setNumber] = useState("");
  const [sent, setSent] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const queries = useQueryClient();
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
        setClaiming(true);
        const { error } = await supabase.auth.verifyOtp({ phone: sent, token: code, type: "sms" });
        if (error) throw error;
        try {
          const role = await supabase.rpc("claim_primary_role", { _role: "landlord" });
          if (role.error)
            throw new Error("This account belongs to the other app. Use its sign-in screen.");
          await api("l/claim");
          await queries.invalidateQueries({ queryKey: ["me"] });
        } catch (e) {
          await supabase.auth.signOut();
          throw e;
        }
      }
    } catch (e) {
      setError(e);
    } finally {
      setClaiming(false);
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
      <Image
        source={require("../../assets/icon.png")}
        accessibilityLabel="RentalOS Partner"
        resizeMode="contain"
        style={{ width: 100, height: 100, alignSelf: "center", borderRadius: 16 }}
      />
      <Text style={{ color: c.text, fontSize: 25, fontWeight: "800" }}>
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
