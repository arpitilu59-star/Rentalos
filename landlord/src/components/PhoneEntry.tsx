import React from "react";
import { Linking, ScrollView, Pressable, View } from "react-native";
import { Brand } from "@/components/Brand";
import { Button } from "@/components/ui";
import { Text, TextInput } from "@/components/Text";
import { LangPicker } from "@/components/LangPicker";
import { useColors } from "@/theme";
import { WEB } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { useReverseLogin } from "@/lib/use-reverse-login";

export function PhoneEntry({
  role,
  initialSignup,
}: {
  role: "tenant" | "landlord";
  initialSignup: boolean;
}) {
  const c = useColors();
  const r = useReverseLogin({
    role,
    base: WEB,
    auth: supabase.auth,
    finish: async () => {},
    initialSignup,
    open: async (url) => {
      try {
        await Linking.openURL(url);
      } catch {
        throw Error("Open WhatsApp on this phone or continue with email.");
      }
    },
  });
  const field = {
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.bg,
    color: c.text,
    borderRadius: 14,
    padding: 14,
    fontSize: 16,
  };
  const link = (title: string, action: () => void) => (
    <Pressable
      disabled={r.busy}
      accessibilityRole="button"
      onPress={action}
      style={{ minHeight: 44, justifyContent: "center" }}
    >
      <Text
        style={{
          color: c.primary,
          fontWeight: "700",
          textDecorationLine: "underline",
          textAlign: "center",
        }}
      >
        {title}
      </Text>
    </Pressable>
  );
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        flexGrow: 1,
        justifyContent: "center",
        gap: 14,
        padding: 22,
        backgroundColor: c.bg,
      }}
    >
      <Brand />
      <LangPicker />
      <View
        style={{
          gap: 12,
          backgroundColor: c.card,
          borderRadius: 22,
          padding: 18,
          borderWidth: 1,
          borderColor: c.border,
        }}
      >
        <Text accessibilityRole="header" editorial style={{ fontSize: 26, color: c.text }}>
          {r.sent
            ? "Check your email"
            : r.pending
              ? "Confirm in WhatsApp"
              : r.signup
                ? "Create account"
                : r.passwordMode
                  ? "Password login"
                  : "Sign in with OTP"}
        </Text>
        {r.sent ? (
          <React.Fragment>
            {r.signup && <Text style={{ color: c.ok }}>WhatsApp confirmed</Text>}
            <Text verbatim style={{ color: c.text }}>
              {r.email}
            </Text>
            <Text style={{ color: c.text }}>Email verification code</Text>
            <TextInput
              style={field}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              value={r.code}
              maxLength={10}
              onChangeText={r.setCode}
              editable={!r.busy}
            />
            {link("Resend email code", r.resend)}
          </React.Fragment>
        ) : r.pending ? (
          <React.Fragment>
            <Text style={{ color: c.text }}>
              Send the prepared message within 5 minutes from this number. Confirm in WhatsApp, then
              return here.
            </Text>
            <Text verbatim style={{ color: c.text, fontWeight: "bold" }}>
              {r.pending.phone} · {r.pending.ref.slice(-6)}
            </Text>
            <Text style={{ color: c.muted }}>
              Only approve a request you started here. Never forward it.
            </Text>
            <Button title="Open WhatsApp" disabled={r.busy} kind="ghost" onPress={r.reopen} />
          </React.Fragment>
        ) : (
          <React.Fragment>
            {!r.signup && !r.passwordMode && (
              <View style={{ flexDirection: "row", gap: 6 }}>
                {(["whatsapp", "email"] as const).map((mode) => (
                  <Pressable
                    key={mode}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: r.mode === mode }}
                    disabled={r.busy}
                    onPress={() => r.change(mode)}
                    style={{
                      flex: 1,
                      justifyContent: "center",
                      minHeight: 46,
                      backgroundColor: c.bg,
                      borderRadius: 12,
                      borderWidth: 1,
                      borderColor: r.mode === mode ? c.primary : c.border,
                    }}
                  >
                    <Text
                      style={{
                        textAlign: "center",
                        fontWeight: "700",
                        color: r.mode === mode ? c.primary : c.muted,
                      }}
                    >
                      {mode === "email" ? "Email OTP" : "WhatsApp"}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
            {r.signup && (
              <>
                <Text style={{ color: c.muted }}>
                  Verify your WhatsApp number first, then enter your email OTP.
                </Text>
                <Text style={{ color: c.text }}>Full name</Text>
                <TextInput
                  style={field}
                  maxLength={120}
                  autoComplete="name"
                  value={r.name}
                  onChangeText={r.setName}
                  editable={!r.busy}
                />
              </>
            )}
            {!r.direct && !r.passwordMode && (
              <>
                <Text style={{ color: c.text }}>WhatsApp mobile number</Text>
                <TextInput
                  style={field}
                  autoComplete="tel"
                  keyboardType="phone-pad"
                  placeholder="+91 98765 43210"
                  placeholderTextColor={c.muted}
                  value={r.number}
                  onChangeText={r.setNumber}
                  editable={!r.busy}
                />
              </>
            )}
            {r.mode !== "whatsapp" && (
              <>
                <Text style={{ color: c.text }}>Email address</Text>
                <TextInput
                  style={field}
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  value={r.email}
                  onChangeText={r.setEmail}
                  editable={!r.busy}
                />
              </>
            )}
            {r.passwordMode && (
              <>
                <Text style={{ color: c.text }}>Password</Text>
                <TextInput
                  style={field}
                  secureTextEntry
                  autoComplete="current-password"
                  value={r.password}
                  onChangeText={r.setPassword}
                  editable={!r.busy}
                />
                {link("Forgot password?", r.resetPassword)}
              </>
            )}
          </React.Fragment>
        )}
        {!!r.error && (
          <Text accessibilityRole="alert" style={{ color: c.danger }}>
            {r.error}
          </Text>
        )}
        {!!r.info && <Text style={{ color: c.muted }}>{r.info}</Text>}
        <Button title={r.title} onPress={r.submit} busy={r.busy} />
        {(r.pending || r.sent) && link("Start again", () => r.change(r.mode))}
        {r.pending && !r.signup && link("Use email OTP", () => r.change("email"))}
      </View>
      {!r.signup && !r.passwordMode ? (
        <View
          style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-around", gap: 8 }}
        >
          {link("Log in with password", () => r.change("password"))}
          {link("Sign up", () => r.change("signup"))}
        </View>
      ) : (
        link("Back to OTP login", () => r.change("whatsapp"))
      )}
    </ScrollView>
  );
}
