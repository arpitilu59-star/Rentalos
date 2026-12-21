import { requireOptionalNativeModule } from "expo";
import React, { useState } from "react";
import { Linking, Switch, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Text, TextInput } from "@/components/Text";
import { Button, Card, ErrorText } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useColors } from "@/theme";

const role = "landlord";
const proofModule = requireOptionalNativeModule<{attest:(nonce:string)=>Promise<unknown>}>("RentalProof");
type Status = {
  activeRoles?: string[];
  link: { phone_e164: string; verified: boolean; opted_in: boolean } | null;
  verificationAvailable: boolean;
  liveDelivery: boolean;
  chatUrl?: string | null;
};

export function WhatsAppProfile() {
  const c = useColors();
  const { session } = useAuth();
  const qc = useQueryClient();
  const key = ["whatsapp-profile", session?.user.id];
  const q = useQuery({ queryKey: key, queryFn: () => api<Status>("whatsapp-link/status",{role}), enabled: !!session });
  const [invite,setInvite] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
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
        await Linking.openURL(reply.url);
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
  const link = q.data?.link;
  const input = { color: c.text, borderColor: c.border, borderWidth: 1, borderRadius: 10, padding: 12 };
  return (
    <Card style={{ gap: 10 }}>
      <Text style={{ color: c.text, fontSize: 18, fontWeight: "700" }}>WhatsApp verification</Text>
      {q.isPending && <Text style={{ color: c.muted }}>Loading WhatsApp preferences…</Text>}
      {q.isError && <Button kind="ghost" title="Retry" onPress={() => { void q.refetch(); }} />}
      <ErrorText error={action.error ?? q.error} />
      {q.data && (link?.verified && q.data.activeRoles?.includes(role) ? <>
        <Text style={{ color: c.text }}>Verified number · {link.phone_e164}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Text style={{ color: c.text, flex: 1 }}>Optional WhatsApp notifications</Text>
          <Switch accessibilityLabel="Optional WhatsApp notifications" value={link.opted_in} disabled={action.isPending} onValueChange={() => action.mutate("consent")} />
        </View>
        {q.data.chatUrl && <Button title="Open RentalOS chat" onPress={() => { void Linking.openURL(q.data!.chatUrl + "?text=START"); }} />}
        {!q.data.liveDelivery && <Text style={{ color: c.muted }}>Automation will start after RentalOS activates its messaging number.</Text>}
        <Button kind="ghost" title="Unlink number" disabled={action.isPending} onPress={() => action.mutate("unlink")} />
      </> : (q.data.verificationAvailable || q.data.chatUrl) ? <>
        <Text style={{ color: c.muted }}>Enter your personal WhatsApp number, not the RentalOS business number. Send the prepared message from this same number. Confirm in WhatsApp and send START. Notifications are optional. STOP pauses chat and alerts. Unlink removes access for both apps.</Text>
        <TextInput accessibilityLabel="WhatsApp number with country code" keyboardType="phone-pad" placeholder="+91 mobile number" placeholderTextColor={c.muted} style={input} value={phone} onChangeText={(v) => { setPhone(v); setSent(null); setInvite(null); }} editable={!action.isPending} />
        {q.data.chatUrl && (invite ? <>
          <Text style={{color:c.text}}>Send the prepared message within 10 minutes. Check the role in the reply and send START. Never forward the link.</Text>
          <Button title="Open WhatsApp" onPress={() => { void Linking.openURL(invite); }} />
          <Button title="Check status" kind="ghost" onPress={() => { void q.refetch(); }} />
          <Button title="Start again" kind="ghost" onPress={() => setInvite(null)} />
        </> : <Button title="Connect WhatsApp" disabled={!phone || action.isPending} onPress={() => action.mutate("pair")} />)}
        {q.data.verificationAvailable && !invite && <Button title={sent ? "Resend WhatsApp code" : "Send WhatsApp code"} disabled={!phone || action.isPending} onPress={() => action.mutate("start")} />}
        {sent && <>
          <Text style={{ color: c.text }}>Enter the code sent to {sent.phone}.</Text>
          <TextInput accessibilityLabel="Six-digit code" keyboardType="number-pad" maxLength={6} style={input} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ""))} />
          <Button title="Verify number" disabled={code.length !== 6 || action.isPending} onPress={() => action.mutate("confirm")} />
        </>}
      </> : <Text style={{ color: c.muted }}>Chat is not available right now. Please try again later.</Text>)}
    </Card>
  );
}
