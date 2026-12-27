import React, { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Button, Card, ErrorText } from "@/components/ui";
import { Text, TextInput } from "@/components/Text";
import { useColors } from "@/theme";
import { api, WEB } from "@/lib/api";
import { supabase } from "@/lib/supabase";

type Invite = {
  id: string;
  revision: number;
  room: string;
  bed: string;
  property: string;
  start: string;
};
type Pending = { verified: boolean; ending?: string; invites: Invite[] };
export default function Join() {
  const { property } = useLocalSearchParams<{ property?: string }>();
  const viaQR = !!property && /^[a-f0-9-]{36}$/i.test(property);
  const enabled = process.env.EXPO_PUBLIC_PG_INVITES === "true";
  const c = useColors(),
    router = useRouter(),
    qc = useQueryClient();
  const [agree, setAgree] = useState(false),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  const [mobile, setMobile] = useState(""),
    [sent, setSent] = useState(""),
    [code, setCode] = useState("");
  const q = useQuery({
    queryKey: ["pg-pending"],
    queryFn: () => api<Pending>("pg/pending"),
    enabled,
    staleTime: 0,
    retry: false,
  });
  const auth = useQuery({
    queryKey: ["pg-phone-provider"],
    queryFn: async () => {
      const res = await fetch(WEB + "/api/auth/whatsapp/status");
      if (!res.ok) return false;
      const v = await res.json();
      return v.available === true && v.channel !== "whatsapp";
    },
    enabled: enabled && q.data?.verified === false,
  });
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  const verify = () =>
    void run(async () => {
      if (!sent) {
        const phone =
          "+91" + mobile.replace(/[ ()-]/g, "").replace(/^(?:\+91|91|0)(?=\d{10}$)/, "");
        if (!/^\+91[6-9]\d{9}$/.test(phone)) throw Error("Enter your own Indian mobile number.");
        const { data, error } = await supabase.auth.getUser();
        if (error || !data.user || data.user.phone_confirmed_at)
          throw Error("Check your existing number in Profile before continuing.");
        const result = await supabase.auth.updateUser({ phone });
        if (result.error)
          throw Error("Could not send a verification code. Check the number and try later.");
        setSent(phone);
      } else {
        const { error } = await supabase.auth.verifyOtp({
          type: "phone_change",
          phone: sent,
          token: code,
        });
        if (error) throw Error("Check the latest code and try again.");
        setCode("");
        setSent("");
        await q.refetch();
      }
    });
  const act = (op: "accept" | "dispute" | "consent" | "withdraw" | "renew", inv?: Invite) =>
    void run(async () => {
      const response = await api<{ verified?: boolean; joined?: boolean }>(
        "pg/" + op,
        inv ? { id: inv.id, revision: inv.revision } : op === "consent" ? { property, agree } : {},
      );
      if (response.verified === false) throw Error("Verify your own number first.");
      if (op === "accept" && response.joined) {
        await qc.invalidateQueries({ queryKey: ["home"] });
        await q.refetch();
        router.replace("/stay" as never);
        return;
      }
      setAgree(false);
      setNotice(
        op === "dispute"
          ? "Paused for owner review."
          : op === "withdraw"
            ? "PG invitation permission withdrawn."
            : "Request recorded. If eligible, you can review your invitation in the Tenant app.",
      );
      if (op !== "consent" || !viaQR) await q.refetch();
    });
  const title = { fontSize: 22, fontWeight: "700" as const, color: c.text };
  const note = { color: c.muted, lineHeight: 21 };
  const input = {
    borderWidth: 1,
    borderColor: c.border,
    color: c.text,
    padding: 14,
    borderRadius: 12,
  };
  if (!enabled)
    return <Text style={note}>PG invitations are unavailable. Contact support@rentalos.in.</Text>;
  return (
    <ScrollView
      contentContainerStyle={{ padding: 18, gap: 14, backgroundColor: c.bg }}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={title}>{viaQR ? "Request a PG invitation" : "Join your PG"}</Text>
      <Text style={note}>
        Use the number you gave at admission. Joining is free. This does not turn on chat, marketing
        or rent reminders.
      </Text>
      {q.isLoading && <Text style={note}>Checking your account…</Text>}
      <ErrorText error={q.error || error} />
      {!!notice && (
        <Text accessibilityLiveRegion="polite" style={{ color: c.primary }}>
          {notice}
        </Text>
      )}
      {q.data?.verified === false && (
        <Card style={{ gap: 12 }}>
          <Text style={note}>
            Verify the invited number. You can also connect your own WhatsApp number in Profile. If
            you use phone sign-in, switch to your verified phone account.
          </Text>
          {auth.data && (
            <>
              <TextInput
                style={input}
                placeholderTextColor={c.muted}
                value={sent ? code : mobile}
                keyboardType="number-pad"
                maxLength={sent ? 6 : 16}
                placeholder={sent ? "Verification code" : "Mobile number"}
                onChangeText={sent ? setCode : setMobile}
              />
              <Button
                title={sent ? "Verify code" : "Send WhatsApp code"}
                busy={busy}
                onPress={verify}
              />
              {sent && (
                <Button
                  kind="ghost"
                  title="Change number"
                  onPress={() => {
                    setSent("");
                    setCode("");
                  }}
                />
              )}
            </>
          )}
          <Button
            title="Open Profile"
            kind="ghost"
            onPress={() => router.push("/(tabs)/profile" as never)}
          />
        </Card>
      )}
      {q.data?.verified &&
        (viaQR ? (
          <Card style={{ gap: 14 }}>
            <Text style={note}>
              Number ending {q.data.ending}. Only request a link if you recognise this reception QR.
            </Text>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: agree }}
              disabled={busy}
              onPress={() => setAgree((v) => !v)}
            >
              <Text style={{ color: c.text, lineHeight: 23 }}>
                {agree ? "☑ " : "☐ "}I agree to receive my PG joining link from RentalOS on this
                WhatsApp number. I can withdraw permission at any time.
              </Text>
            </Pressable>
            <Button
              title="Request my invitation"
              disabled={!agree}
              busy={busy}
              onPress={() => act("consent")}
            />
            <Button
              title="Continue without WhatsApp"
              kind="ghost"
              onPress={() => router.replace("/join" as never)}
            />
          </Card>
        ) : (
          <View style={{ gap: 12 }}>
            <Text style={note}>
              Verified number ending {q.data.ending} · Check your property, room and bed before
              joining.
            </Text>
            {q.data.invites.map((inv) => (
              <Card key={inv.id} style={{ gap: 12 }}>
                <Text verbatim style={title}>
                  {inv.property}
                </Text>
                <Text verbatim style={{ color: c.text, fontWeight: "700", fontSize: 18 }}>
                  Room {inv.room} · Bed {inv.bed}
                </Text>
                <Text style={note}>Move-in · {inv.start}</Text>
                <Button title="Join this bed" busy={busy} onPress={() => act("accept", inv)} />
                <Button
                  kind="ghost"
                  title="Details wrong"
                  disabled={busy}
                  onPress={() => act("dispute", inv)}
                />
              </Card>
            ))}
            {!q.data.invites.length && (
              <>
                <Text style={note}>
                  No current invitation for this account. Check your number or request a review of
                  an expired invitation.
                </Text>
                <Button title="Request a new invitation" busy={busy} onPress={() => act("renew")} />
              </>
            )}
          </View>
        ))}
      <Button kind="ghost" title="Check again" disabled={busy} onPress={() => void q.refetch()} />
      {q.data?.verified && (
        <Button
          title="Withdraw PG invitation permission"
          kind="ghost"
          disabled={busy}
          onPress={() => act("withdraw")}
        />
      )}
      <Button
        kind="ghost"
        title="Sign out & switch account"
        disabled={busy}
        onPress={() =>
          void run(async () => {
            const { error } = await supabase.auth.signOut({ scope: "local" });
            if (error) throw error;
          })
        }
      />
    </ScrollView>
  );
}
