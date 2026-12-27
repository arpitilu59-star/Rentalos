import { Image as WelcomeImage } from "react-native";
import { Brand } from "@/components/Brand";
import { PhoneEntry } from "@/components/PhoneEntry";
import { LangPicker } from "@/components/LangPicker";
import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View, Pressable } from "react-native";
import { Text, TextInput } from "@/components/Text";
import { supabase } from "@/lib/supabase";
import { useColors, R } from "@/theme";
import { Button, ErrorText } from "@/components/ui";

export default function Login() {
  return <PhoneEntry legacy={<EmailLogin />} />;
}
function EmailLogin() {
  const c = useColors();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [info, setInfo] = useState("");
  const input = {
    backgroundColor: c.card,
    borderColor: c.border,
    borderWidth: 1,
    borderRadius: R.m,
    padding: 13,
    color: c.text,
    fontSize: 15,
  } as const;

  const [challenge, setChallenge] = useState("");
  const [code, setCode] = useState("");
  const [retryAt, setRetryAt] = useState(0);
  const requestCode = async () => {
    if (busy) return;
    setErr(null);
    setInfo("");
    const address = challenge || email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address))
      return setErr(new Error("Enter a valid email address."));
    if (Date.now() < retryAt)
      return setErr(new Error("Wait a minute before requesting another code."));
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: address,
        options: {
          shouldCreateUser: false,
          emailRedirectTo: "https://www.rentalos.in/landlord/login",
        },
      });
      if (error)
        throw new Error("Could not request an email. Check the address or try again later.");
      setRetryAt(Date.now() + 60000);
      setChallenge(address);
      setCode("");
      setPw("");
      setInfo("If registered, use the latest email code. Check spam too.");
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };
  const verify = async () => {
    if (busy) return;
    setErr(null);
    setBusy(true);
    try {
      if (!/^\d{6,10}$/.test(code)) throw Error("Enter the complete email code.");
      const { data, error } = await supabase.auth.verifyOtp({
        email: challenge,
        token: code,
        type: "email",
      });
      if (error || !data.session) throw Error("Invalid or expired code. Use the latest email.");
      setCode("");
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };
  const submit = async () => {
    setErr(null);
    setInfo("");
    setBusy(true);
    try {
      if (!email.trim() || pw.length < 6)
        throw new Error("Email aur kam se kam 6 akshar ka password likhein.");
      if (mode === "up") {
        if (name.trim().length < 2) throw new Error("Apna naam likhein.");

        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password: pw,
          options: { data: { full_name: name.trim(), intended_role: "landlord" } },
        });
        if (error) {
          throw new Error(error.message);
        }
        if (!data.session) {
          setChallenge(email.trim());
          setPw("");
          setCode("");
          if (data.user?.identities?.length !== 0) setRetryAt(Date.now() + 60000);
          setInfo(
            "For a new account, enter the code in your email. Already registered? Request a sign-in code or use your password.",
          );
          return;
        }
        return;
      }
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password: pw,
      });
      if (error)
        throw new Error(
          error.message === "Invalid login credentials"
            ? "Email ya password galat hai."
            : error.message,
        );
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };
  const reset = async () => {
    if (busy) return;
    setErr(null);
    setInfo("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
      return setErr(new Error("Enter a valid email address."));
    setBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: "https://www.rentalos.in/reset-password",
      });
      if (error) throw error;
      setInfo("If you have an account, check your email for the reset link.");
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.bg }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24, gap: 12 }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ alignItems: "center", marginBottom: 12 }}>
          <Brand />
          <WelcomeImage
            source={require("../assets/editorial/home.webp")}
            accessible={false}
            resizeMode="cover"
            style={{ width: "100%", height: 126, borderRadius: 18, marginTop: 18 }}
          />
        </View>
        <Text style={{ color: c.muted }}>
          Use your RentalOS email for your separate landlord workspace.
        </Text>
        {challenge ? (
          <View style={{ gap: 12 }}>
            <Text style={{ color: c.text }}>Check your email · {challenge}</Text>
            <TextInput
              value={code}
              style={input}
              placeholder="Email verification code"
              autoComplete="one-time-code"
              keyboardType="number-pad"
              maxLength={10}
              onChangeText={(v) => setCode(v.replace(/\D/g, ""))}
            />
            <ErrorText error={err} />
            {info ? <Text style={{ color: c.muted }}>{info}</Text> : null}
            <Button title="Verify and continue" onPress={verify} busy={busy} />
            <Pressable disabled={busy} onPress={requestCode}>
              <Text style={{ color: c.primary }}>Request sign-in code</Text>
            </Pressable>
            <Pressable
              disabled={busy}
              onPress={() => {
                setChallenge("");
                setCode("");
                setErr(null);
                setInfo("");
                setMode("in");
              }}
            >
              <Text style={{ color: c.muted }}>Change email or sign in</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {mode === "up" ? (
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Aapka naam"
                placeholderTextColor={c.muted}
                style={input}
              />
            ) : null}
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="Email"
              placeholderTextColor={c.muted}
              autoCapitalize="none"
              keyboardType="email-address"
              style={input}
            />
            <TextInput
              value={pw}
              onChangeText={setPw}
              placeholder="Password"
              placeholderTextColor={c.muted}
              secureTextEntry
              style={input}
            />
            <LangPicker />
            <ErrorText error={err} />
            {info ? <Text style={{ color: c.ok, fontSize: 13 }}>{info}</Text> : null}
            <Button
              title={mode === "in" ? "Sign in" : "Landlord account banayein"}
              busy={busy}
              onPress={submit}
            />
            <Pressable
              onPress={() => {
                setMode(mode === "in" ? "up" : "in");
                setErr(null);
              }}
            >
              <Text style={{ color: c.primary, textAlign: "center", fontWeight: "600" }}>
                {mode === "in" ? "Naya account banayein" : "Pehle se account hai? Sign in"}
              </Text>
            </Pressable>
            {mode === "in" ? (
              <Pressable disabled={busy} onPress={reset}>
                <Text style={{ color: c.muted, textAlign: "center" }}>Password bhool gaye?</Text>
              </Pressable>
            ) : null}
            <Pressable disabled={busy} onPress={requestCode}>
              <Text style={{ color: c.primary, textAlign: "center" }}>Sign in with email code</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
