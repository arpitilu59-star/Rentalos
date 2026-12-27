import { Image as WelcomeImage } from "react-native";
import { Brand } from "@/components/Brand";
import { PhoneEntry } from "@/components/PhoneEntry";
import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View, Pressable } from "react-native";
import { Text, TextInput } from "@/components/Text";
import { supabase } from "@/lib/supabase";
import { useColors, R } from "@/theme";
import { LangPicker } from "@/components/LangPicker";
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
          emailRedirectTo: "https://www.rentalos.in/tenant/login",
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
        throw new Error("Enter your email and a password of at least 6 characters.");
      if (mode === "in") {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password: pw,
        });
        if (error)
          throw new Error(
            error.message === "Invalid login credentials"
              ? "Wrong email or password."
              : error.message,
          );
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password: pw,
          options: { data: { full_name: name.trim() } },
        });
        if (error) throw new Error(error.message);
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
      }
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
          <View style={{ marginTop: 10 }}>
            <LangPicker />
          </View>
        </View>
        <Text style={{ color: c.muted }}>
          Use your RentalOS email for your separate tenant workspace.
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
            {mode === "up" && (
              <TextInput
                style={input}
                placeholder="Full name"
                placeholderTextColor={c.muted}
                value={name}
                onChangeText={setName}
              />
            )}
            <TextInput
              style={input}
              placeholder="Email"
              placeholderTextColor={c.muted}
              autoCapitalize="none"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
            />
            <TextInput
              style={input}
              placeholder="Password"
              placeholderTextColor={c.muted}
              secureTextEntry
              value={pw}
              onChangeText={setPw}
            />
            <ErrorText error={err} />
            {info ? <Text style={{ color: c.primary, fontSize: 13 }}>{info}</Text> : null}
            <Button
              title={mode === "in" ? "Sign in" : "Create account"}
              onPress={submit}
              busy={busy}
            />
            {mode === "in" && (
              <Pressable disabled={busy} onPress={reset}>
                <Text style={{ color: c.muted, textAlign: "center", marginTop: 4 }}>
                  Forgot password?
                </Text>
              </Pressable>
            )}
            <Pressable
              onPress={() => {
                setMode(mode === "in" ? "up" : "in");
                setErr(null);
                setInfo("");
              }}
            >
              <Text
                style={{ color: c.primary, textAlign: "center", marginTop: 8, fontWeight: "600" }}
              >
                {mode === "in" ? "New here? Create an account" : "Already have an account? Sign in"}
              </Text>
            </Pressable>
            <Pressable disabled={busy} onPress={requestCode}>
              <Text style={{ color: c.primary, textAlign: "center" }}>Sign in with email code</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
