import React, { useRef, useState } from "react";
import { Pressable, View, Linking } from "react-native";
import { Button, Card } from "./ui";
import { Text } from "./Text";
import { useColors } from "@/theme";
import { useLang } from "@/lib/i18n";
import { api, WEB } from "@/lib/api";

type Row = {
  name: string;
  room: string;
  property: string;
  suffix: string | null;
  linked: boolean;
  stage: string;
  snapshot: string;
};
type Report = { rows: Row[]; enabled: boolean; queued: number };
const labels: Record<string, [string, string]> = {
  eligible: ["Ready", "तैयार"],
  unavailable: ["Unavailable", "अनुपलब्ध"],
  invalid: ["Check number", "नंबर जाँचें"],
  pg: ["See PG invites", "पीजी निमंत्रण देखें"],
  duplicate: ["Same number", "नंबर दोबारा आया"],
  queued: ["Queued", "कतार में"],
  sending: ["Sending", "भेज रहे हैं"],
  sent: ["Accepted by WhatsApp", "WhatsApp ने स्वीकार किया"],
  delivered: ["Delivered", "पहुँचा"],
  read: ["Read", "पढ़ा गया"],
  failed: ["Failed", "विफल"],
  unknown: ["Unconfirmed", "पुष्टि शेष"],
  cancelled: ["Cancelled", "रद्द"],
};
export function TenantInvites() {
  const c = useColors(),
    hi = useLang().lang === "hi";
  const [open, setOpen] = useState(false),
    [data, setData] = useState<Report>(),
    [selected, setSelected] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  const lock = useRef(false);
  const ready = data?.rows.filter((r) => r.stage === "eligible") ?? [];
  const canSend = !!data?.enabled && !busy;
  async function run(send = false) {
    if (lock.current || (send && (!canSend || !selected.length))) return;
    lock.current = true;
    setBusy(true);
    setError(false);
    try {
      const report = await api<Report>(
        "tenant-access/" + (send ? "queue" : "list"),
        send ? { requested: true, snapshots: selected } : {},
      );
      if (!Array.isArray(report.rows)) throw Error();
      setData(report);
    } catch {
      setError(true);
      setData(undefined);
    } finally {
      setBusy(false);
      lock.current = false;
      setSelected([]);
    }
  }
  return (
    <View style={{ gap: 8 }}>
      <Button
        kind="ghost"
        title={
          open
            ? hi
              ? "निमंत्रण बंद करें"
              : "Hide invitations"
            : hi
              ? "WhatsApp पर किरायेदारों को आमंत्रित करें"
              : "Invite tenants on WhatsApp"
        }
        onPress={() => {
          setOpen(!open);
          if (!open) void run();
        }}
      />
      {open && (
        <Card style={{ gap: 12 }}>
          <Text style={{ color: c.text }}>
            {hi
              ? "सभी संपत्तियों के लिए हर नंबर पर एक लिंक जाएगा। केवल उन्हीं को चुनें जिन्होंने WhatsApp पर लिंक माँगा है। चयन करके आप इसकी पुष्टि करते हैं।"
              : "RentalOS sends one link per number across all properties. Select only tenants who requested this link on WhatsApp. Selecting confirms their request."}
          </Text>
          <Button
            kind="ghost"
            busy={busy}
            onPress={() => void run()}
            title={hi ? "स्थिति जाँचें" : "Refresh status"}
          />
          {error && (
            <Text style={{ color: c.danger }}>
              {hi
                ? "स्थिति की पुष्टि नहीं हुई। फिर से जाँचें।"
                : "Could not confirm. Refresh to check status."}
            </Text>
          )}
          {data && !data.enabled && (
            <>
              <Text style={{ color: c.muted }}>
                {hi
                  ? "WhatsApp की मंज़ूरी या सेटअप शेष है। कोई संदेश नहीं भेजा जाएगा।"
                  : "WhatsApp approval or setup pending. Sending is off."}
              </Text>
              <Button
                kind="ghost"
                title={hi ? "पोर्टल लिंक देखें" : "View portal link"}
                onPress={() =>
                  void Linking.openURL(WEB + "/tenant-access.html").catch(() => setError(true))
                }
              />
            </>
          )}
          {data && (
            <Text style={{ color: c.text }}>
              {ready.length}
              {hi ? " तैयार · " : " ready · "}
              {data.rows.length}
              {hi ? " सक्रिय" : " active"}
            </Text>
          )}
          {canSend && ready.length > 0 && ready.length <= 500 && (
            <Button
              kind="ghost"
              title={
                selected.length === ready.length
                  ? hi
                    ? "चयन हटाएँ"
                    : "Clear selection"
                  : hi
                    ? "सभी पात्र किरायेदारों ने लिंक माँगा है"
                    : "All eligible tenants requested the link"
              }
              onPress={() =>
                setSelected(selected.length === ready.length ? [] : ready.map((r) => r.snapshot))
              }
            />
          )}
          {data?.rows.map((r) => {
            const checked = selected.includes(r.snapshot),
              disabled = !canSend || r.stage !== "eligible" || (!checked && selected.length >= 500);
            return (
              <Pressable
                key={r.snapshot}
                accessibilityRole="checkbox"
                accessibilityState={{ disabled, checked }}
                disabled={disabled}
                onPress={() =>
                  setSelected((prev) =>
                    prev.includes(r.snapshot)
                      ? prev.filter((s) => s !== r.snapshot)
                      : [...prev, r.snapshot],
                  )
                }
                style={{
                  minHeight: 54,
                  borderTopColor: c.border,
                  borderTopWidth: 1,
                  paddingTop: 10,
                  gap: 3,
                }}
              >
                <Text verbatim style={{ color: c.text, fontWeight: "700" }}>
                  {checked ? "☑  " : disabled ? "" : "☐  "}
                  {r.name}
                  {r.suffix ? " · •••• " + r.suffix : ""}
                </Text>
                <Text verbatim style={{ color: c.muted }}>
                  {r.property} · {r.room}
                </Text>
                <Text style={{ color: c.text }}>
                  {r.stage === "read" && <Text verbatim style={{ color: "#1685CF" }}>✓✓ </Text>}
                  {(labels[r.stage] ?? labels.unavailable)[hi ? 1 : 0]}
                </Text>
              </Pressable>
            );
          })}
          {data?.enabled && (
            <Button
              title={
                (hi ? "जुड़ने का लिंक भेजें" : "Send joining link") + " (" + selected.length + ")"
              }
              disabled={!canSend || !selected.length}
              onPress={() => void run(true)}
            />
          )}
          {!!data?.queued && (
            <Text style={{ color: c.text }}>
              {data.queued}
              {hi
                ? " कतार में जोड़े गए। स्थिति ऊपर देखें।"
                : " added to queue. Check each status above."}
            </Text>
          )}
        </Card>
      )}
    </View>
  );
}
