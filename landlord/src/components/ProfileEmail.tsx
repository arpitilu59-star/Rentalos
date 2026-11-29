import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { Text, TextInput } from "@/components/Text";
import { Button } from "@/components/ui";
import { useColors } from "@/theme";
import { supabase } from "@/lib/supabase";
import { WEB } from "@/lib/api";
export function ProfileEmail() {
  const c = useColors();
  const [email, setEmail] = useState("");
  const [verified, setVerified] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let live = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (live && data.user) {
        setEmail(data.user.email ?? "");
        if (data.user.email_confirmed_at) setVerified(data.user.email ?? "");
      }
    });
    return () => {
      live = false;
    };
  }, []);
  async function submit() {
    setBusy(true);
    setNotice("");
    try {
      const { error } = await supabase.auth.updateUser(
        { email: email.trim() },
        { emailRedirectTo: WEB + "/landlord/login" },
      );
      setNotice(error ? error.message : "Check your inbox for the confirmation link.");
    } catch {
      setNotice("Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: c.text }}>Email address</Text>
      <TextInput
        keyboardType="email-address"
        autoComplete="email"
        autoCapitalize="none"
        value={email}
        onChangeText={setEmail}
        style={{
          borderRadius: 12,
          borderWidth: 1,
          borderColor: c.border,
          color: c.text,
          padding: 12,
        }}
      />
      {email && email === verified ? (
        <Text style={{ color: c.text }}>Verified email</Text>
      ) : (
        <Button
          kind="ghost"
          title="Verify email"
          busy={busy}
          disabled={!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())}
          onPress={submit}
        />
      )}
      {!!notice && (
        <Text accessibilityLiveRegion="polite" style={{ color: c.muted }}>
          {notice}
        </Text>
      )}
    </View>
  );
}
