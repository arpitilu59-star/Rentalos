import React, { useEffect, useState, useRef } from "react";
import { Linking, ScrollView } from "react-native";
import { useLocalSearchParams } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useFocusEffect } from "expo-router";
import { Text } from "@/components/Text";
import { Button } from "@/components/ui";
import { api } from "@/lib/api";
import { useColors } from "@/theme";
type Status = {
  available: boolean;
  label: string;
  verification: { document_label: string } | null;
};
const key = "digilocker_pending_state";
export default function Verification() {
  const c = useColors(),
    p = useLocalSearchParams<{ state?: string; code?: string }>();
  const [status, setStatus] = useState<Status | null>(null),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const consumed = useRef("");
  useFocusEffect(
    React.useCallback(() => {
      let live = true;
      api<Status>("digilocker/status")
        .then((r) => {
          if (live) setStatus(r);
        })
        .catch(() => {
          if (live) setMessage("Could not load your verification status.");
        });
      return () => {
        live = false;
      };
    }, []),
  );
  useEffect(() => {
    if (!p.state || consumed.current === p.state) return;
    consumed.current = p.state;
    async function finish() {
      const saved = await SecureStore.getItemAsync(key);
      await SecureStore.deleteItemAsync(key);
      if (!saved || saved !== p.state || !p.code)
        throw new Error("Verification stopped. You can start again.");
      await api("digilocker/finish", { state: saved, code: p.code });
      setStatus(await api<Status>("digilocker/status"));
    }
    setBusy(true);
    void finish()
      .catch((e) => setMessage(e.message))
      .finally(() => setBusy(false));
  }, [p.state, p.code]);
  async function start() {
    setBusy(true);
    setMessage("");
    try {
      const r = await api<{ state: string; url: string }>("digilocker/start", {
        client: "partner",
      });
      await SecureStore.setItemAsync(key, r.state);
      await Linking.openURL(r.url);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not open DigiLocker.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScrollView contentContainerStyle={{ padding: 24, gap: 16 }}>
      <Text style={{ fontSize: 24, fontWeight: "800", color: c.text }}>
        DigiLocker verification
      </Text>
      {status?.verification ? (
        <Text style={{ color: c.text }}>
          {status.verification.document_label} verified through DigiLocker.
        </Text>
      ) : (
        status && (
          <>
            <Text style={{ color: c.muted }}>
              {status.available
                ? `With your consent, RentalOS checks your issued ${status.label}. We save the document type and verification date.`
                : "DigiLocker verification will open after RentalOS receives requester approval."}
            </Text>
            <Button
              title="Continue to DigiLocker"
              disabled={!status.available}
              busy={busy}
              onPress={start}
            />
          </>
        )
      )}
      {!!message && (
        <Text accessibilityLiveRegion="polite" style={{ color: c.text }}>
          {message}
        </Text>
      )}
    </ScrollView>
  );
}
