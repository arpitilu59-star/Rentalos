import { CallingRegion } from "./CallingRegion";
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
    project: process.env.EXPO_PUBLIC_SUPABASE_URL!,
    publicKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!,
    auth: supabase.auth,
    finish: async () => {},
    initialSignup,
    open: async (url) => {
      try {
        await Linking.openURL(url);
      } catch {
        throw Error("Open WhatsApp on this phone.");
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
      style={{
        minHeight: 50,
        padding: 10,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: c.primary,
        backgroundColor: c.card,
        justifyContent: "center",
      }}
    >
      <Text
        style={{
          color: c.primary,
          fontWeight: "700",
          fontSize: 16,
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
          {r.setup
            ? "Create a password"
            : r.sent
              ? "Check your email"
              : r.pending
                ? "Confirm in WhatsApp"
                : r.signup
                  ? "Create account"
                  : r.passwordMode
                    ? "Login with password"
                    : "Login with WhatsApp"}
        </Text>
        {r.setup ? (
          <>
            <Text style={{ color: c.ok }}>WhatsApp and email verified</Text>
            <Text style={{ color: c.text }}>Password · At least 10 characters</Text>
            <TextInput
              style={field}
              secureTextEntry
              autoComplete="new-password"
              value={r.password}
              onChangeText={r.setPassword}
              editable={!r.busy}
            />
            <Text style={{ color: c.text }}>Confirm password</Text>
            <TextInput
              style={field}
              secureTextEntry
              autoComplete="new-password"
              value={r.confirm}
              onChangeText={r.setConfirm}
              editable={!r.busy}
            />
          </>
        ) : r.sent ? (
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
            {!r.passwordMode && (
              <Text style={{ color: c.muted }}>
                Approving connects this number to RentalOS chat. Notifications are optional.
              </Text>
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
            {!r.passwordMode && (
              <>
                <Text style={{ color: c.text }}>WhatsApp mobile number</Text>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <CallingRegion iso={r.region} onChange={r.setRegion} disabled={r.busy} />
                  <TextInput
                    style={[field, { flex: 1, minWidth: 0 }]}
                    autoComplete="tel"
                    keyboardType="phone-pad"
                    placeholder={r.region === "IN" ? "98765 43210" : "Mobile number"}
                    placeholderTextColor={c.muted}
                    value={r.number}
                    onChangeText={r.setNumber}
                    editable={!r.busy}
                  />
                </View>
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
      </View>
      {r.passwordMode && link("Forgot password?", r.forgot)}
      {!r.pending && !r.signup && link("Sign up", () => r.change("signup"))}
      {!r.pending && !r.passwordMode && link("Login with password", () => r.change("password"))}
      {r.mode !== "whatsapp" && link("Back to WhatsApp login", () => r.change("whatsapp"))}
      {r.passwordMode && (
        <Text style={{ color: c.muted, textAlign: "center" }}>
          Google Play review accounts can also login here.
        </Text>
      )}
      {link("Email support", () => {
        void Linking.openURL("mailto:support@rentalos.in?subject=Login%20help").catch(() =>
          Linking.openURL(WEB + "/contact"),
        );
      })}
    </ScrollView>
  );
}
