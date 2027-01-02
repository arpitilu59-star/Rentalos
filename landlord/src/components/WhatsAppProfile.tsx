import { requireOptionalNativeModule } from "expo";
import React, { useEffect, useState } from "react";
import { AppState, Linking, Switch, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Text, TextInput } from "@/components/Text";
import { Button, Card, ErrorText } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useColors } from "@/theme";

const role: string = "landlord";
const proofModule = requireOptionalNativeModule<{attest:(nonce:string)=>Promise<unknown>}>("RentalProof");
type Status = {
  activeRoles?: string[];
  link: { phone_e164: string; chat_started_at?: string | null; chat_role?: string | null; verified: boolean; opted_in: boolean } | null;
  verificationAvailable: boolean;
  liveDelivery: boolean;
  chatUrl?: string | null;
};

async function openChat(url: string) {
  const match = /^https:\/\/wa\.me\/(\d+)(?:\?text=([^&]*))?$/.exec(url);
  if (!match) throw new Error("Invalid chat link.");
  const direct = "whatsapp://send?phone=" + match[1] + (match[2] ? "&text=" + match[2] : "");
  try { await Linking.openURL(direct); }
  catch { await Linking.openURL(url); }
}

export function WhatsAppProfile({ savedPhone }: { savedPhone?: string | null }) {
  const c = useColors();
  const { session } = useAuth();
  const qc = useQueryClient();
  const key = ["whatsapp-profile", session?.user.id];
  const q = useQuery({ queryKey: key, queryFn: () => api<Status>("whatsapp-link/status",{role}), enabled: !!session });
  const [invite,setInvite] = useState<string | null>(null);
  const [entered, setPhone] = useState<string | null>(null);
  const link = q.data?.link;
  const phone = entered ?? (link?.verified ? link.phone_e164 : savedPhone || session?.user.phone || "");
  const connected = !!link?.verified && !!q.data?.activeRoles?.includes(role);
  const command = !link?.chat_started_at ? "START" : link.chat_role === role ? "" : role === "landlord" ? "Partner" : "Tenant";
  const {refetch} = q;
  useEffect(() => {
    if (!session) return;
    const sub = AppState.addEventListener("change", state => {
      if (state === "active") void refetch();
    });
    return () => sub.remove();
  }, [session,refetch]);
  useEffect(() => {
    if (connected) { setInvite(null); return; }
    if (!invite) return;
    const expiry = setTimeout(() => setInvite(null), 600000);
    let checks = 0;
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void refetch();
      if (++checks >= 12) clearInterval(timer);
    }, 5000);
    return () => { clearTimeout(expiry); clearInterval(timer); };
  }, [connected,invite,refetch]);
  const [code, setCode] = useState("");
  const [sent, setSent] = useState<{ challenge: string; phone: string } | null>(null);
  const action = useMutation({
    mutationFn: async (op: "pair" | "start" | "confirm" | "consent" | "unlink") => {
      if (op === "pair") {
        const recovery = "Device verification requires the latest official app and supported Android security. Contact support@rentalos.in for help.";
        if (!proofModule) throw new Error(recovery);
        const {nonce}=await api<{nonce:string}>("whatsapp-link/activation",{role,phone});
        const proof=await proofModule.attest(nonce).catch(()=>{throw new Error(recovery)});
        const reply = await api<{url:string}>("whatsapp-link/pair",{role,phone,proof});
        if (!/^https:\/\/wa\.me\/\d+\?text=/.test(reply.url)) throw new Error("Invalid chat link.");
        setInvite(reply.url);
        setSent(null);
        await openChat(reply.url);
      } else if (op === "start") {
        setSent(await api<{ challenge: string; phone: string }>("whatsapp-link/start", { phone }));
        setCode("");
      } else {
        const body = op === "consent" ? { enabled: !q.data?.link?.opted_in }
          : op === "confirm" ? { challenge: sent?.challenge, code } : {};
        await api("whatsapp-link/" + op, body);
        setSent(null);
        setCode("");
        setInvite(null);
        await qc.invalidateQueries({ queryKey: key });
      }
    },
  });
  const reopen = useMutation({mutationFn: openChat});
  const input = { color: c.text, borderColor: c.border, borderWidth: 1, borderRadius: 10, padding: 12 };
  return (
    <Card style={{ gap: 10 }}>
      <Text style={{ color: c.text, fontSize: 18, fontWeight: "700" }}>WhatsApp verification</Text>
      {q.isPending && <Text style={{ color: c.muted }}>Loading WhatsApp preferences…</Text>}
      {q.isError && <Button kind="ghost" title="Retry" onPress={() => { void q.refetch(); }} />}
      <ErrorText error={action.error ?? reopen.error ?? q.error} />
      {q.data && (link?.verified && q.data.activeRoles?.includes(role) ? <>
        <Text style={{ color: c.text }}>Verified number · {link.phone_e164}</Text>
        <Text style={{ color: c.muted }}>{command === "START" ? "Send START in WhatsApp to resume chat." : command ? "Open WhatsApp to switch to this profile." : "WhatsApp chat is active."}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Text style={{ color: c.text, flex: 1 }}>Optional WhatsApp notifications</Text>
          <Switch accessibilityLabel="Optional WhatsApp notifications" value={link.opted_in} disabled={action.isPending} onValueChange={() => action.mutate("consent")} />
        </View>
        {q.data.chatUrl && <Button title="Open RentalOS chat" onPress={() => reopen.mutate(q.data!.chatUrl! + (command ? "?text=" + command : ""))} />}
        {!q.data.liveDelivery && <Text style={{ color: c.muted }}>Automation will start after RentalOS activates its messaging number.</Text>}
        <Button kind="ghost" title="Unlink to change number" disabled={action.isPending} onPress={() => action.mutate("unlink")} />
      </> : (q.data.verificationAvailable || q.data.chatUrl) ? <>
        <Text style={{ color: c.muted }}>1. Check your personal WhatsApp number below.{"\n"}2. Tap Verify WhatsApp number and send the prepared message from that number.{"\n"}3. Check the account in the reply and send START within 10 minutes.</Text>
        <TextInput accessibilityLabel="WhatsApp number with country code" keyboardType="phone-pad" placeholder="+91 mobile number" placeholderTextColor={c.muted} style={input} value={phone} onChangeText={(v) => { action.reset(); reopen.reset(); setPhone(v); setSent(null); setInvite(null); }} editable={!action.isPending} />
        {q.data.chatUrl && (invite ? <>
          <Text style={{color:c.text}}>Send the prepared message within 10 minutes. Check the role in the reply and send START. Never forward the link.</Text>
          <Button title="Open WhatsApp" onPress={() => { reopen.mutate(invite); }} />
          <Button title="Check status" kind="ghost" onPress={() => { void q.refetch(); }} />
          <Button title="Start again" kind="ghost" onPress={() => setInvite(null)} />
        </> : <Button title="Verify WhatsApp number" busy={action.isPending} disabled={!phone.trim() || action.isPending || q.isPending} onPress={() => action.mutate("pair")} />)}
        {q.data.verificationAvailable && !invite && <Button title={sent ? "Resend WhatsApp code" : "Send WhatsApp code"} disabled={!phone || action.isPending} onPress={() => action.mutate("start")} />}
        {sent && <>
          <Text style={{ color: c.text }}>Enter the code sent to {sent.phone}.</Text>
          <TextInput accessibilityLabel="Six-digit code" keyboardType="number-pad" maxLength={6} style={input} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ""))} />
          <Button title="Verify number" disabled={code.length !== 6 || action.isPending} onPress={() => action.mutate("confirm")} />
        </>}
        {link?.verified && <Text style={{ color: c.muted }}>Use the number already linked to your other profile.</Text>}
      </> : <Text style={{ color: c.muted }}>Chat is not available right now. Please try again later.</Text>)}
      <Text style={{color:c.muted,fontSize:12}}>STOP pauses chat and alerts. Unlink removes access for both apps.</Text>
    </Card>
  );
}
