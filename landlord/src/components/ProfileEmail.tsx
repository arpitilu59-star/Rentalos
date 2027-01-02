import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { Text, TextInput } from "@/components/Text";
import { Button } from "@/components/ui";
import { useColors } from "@/theme";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { WEB } from "@/lib/api";
export function ProfileEmail() {
  const c = useColors();
  const { session } = useAuth();
  const [email, setEmail] = useState(session?.user.email ?? "");
  const [verified, setVerified] = useState("");
  const [previous, setPrevious] = useState(false);
  const [pending, setPending] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function verifyCode() {
    if (busy || !pending) return;
    setBusy(true);
    try {
      const { data: before } = await supabase.auth.getUser();
      if (!before.user) throw Error();
      const { error } = await supabase.auth.verifyOtp({
        email: previous ? verified : pending,
        type: "email_change",
        token: code.trim(),
      });
      if (error) throw error;
      setCode("");
      const { data } = await supabase.auth.getUser();
      if (
        data.user?.id === before.user.id &&
        data.user.email_confirmed_at &&
        data.user.email?.toLowerCase() === pending.toLowerCase()
      ) {
        setVerified(pending);
        setPending("");
        setNotice("Email verified for your RentalOS sign-in.");
      } else {
        setPrevious(true);
        setNotice("Now enter the code from your previous inbox to finish changing your email.");
      }
    } catch {
      setNotice("Check the latest code for this email and try again.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    let live = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (live && data.user) {
        setEmail((current) => current || data.user?.email || "");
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
      if (!error) {
        setPrevious(false);
        setPending(email.trim());
        setCode("");
      }
      setNotice(
        error
          ? error.message
          : "Enter the code from the new email first. Keep your previous inbox handy.",
      );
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
        onChangeText={(v) => {
          setEmail(v);
          setPending("");
          setPrevious(false);
          setCode("");
        }}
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
      {pending && pending === email.trim() && (
        <>
          <TextInput
            style={{
              color: c.text,
              padding: 12,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: c.border,
            }}
            placeholderTextColor={c.muted}
            placeholder="Email verification code"
            accessibilityLabel={previous ? "Previous email code" : "New email code"}
            value={code}
            onChangeText={(v) => setCode(v.replace(/\D/g, ""))}
            maxLength={10}
            keyboardType="number-pad"
          />
          <Button
            title="Confirm email code"
            disabled={code.length < 6}
            busy={busy}
            onPress={verifyCode}
          />
        </>
      )}
      {!!notice && (
        <Text accessibilityLiveRegion="polite" style={{ color: c.muted }}>
          {notice}
        </Text>
      )}
    </View>
  );
}
