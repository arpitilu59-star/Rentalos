import React, { useState, useRef } from "react";
import { View, Alert } from "react-native";
import { Text, TextInput } from "@/components/Text";
import { Button } from "@/components/ui";
import { useColors } from "@/theme";
import { api } from "@/lib/api";
import { supabase } from "@/lib/supabase";
export function AccountClosure() {
  const c = useColors(),
    lock = useRef(false);
  const [open, setOpen] = useState(false),
    [confirm, setConfirm] = useState(""),
    [busy, setBusy] = useState(false);
  async function close(permanent: boolean) {
    if (lock.current || confirm !== "DELETE") return;
    lock.current = true;
    setBusy(true);
    try {
      await api("account/close", { confirm, permanent });
      await supabase.auth.signOut({ scope: "local" });
    } catch {
      Alert.alert(
        "Could not close account",
        "Contact support@rentalos.in from your registered email for help.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 10, paddingVertical: 12 }}>
      <Button
        title={open ? "Cancel deletion" : "Delete my account"}
        disabled={busy}
        kind="ghost"
        onPress={() => {
          setConfirm("");
          setOpen(!open);
        }}
      />
      {open && (
        <>
          <Text style={{ color: c.text }}>
            This affects both RentalOS profiles. Schedule deletion to disable login now and keep
            your records for 60 days. Email support@rentalos.in from your registered address within
            60 days for a recovery link. Reconnect WhatsApp after recovery.
          </Text>
          <Text style={{ color: c.text }}>
            Immediate deletion cannot be undone. Type DELETE to choose.
          </Text>
          <TextInput
            style={{
              color: c.text,
              borderWidth: 1,
              borderColor: c.border,
              padding: 12,
              borderRadius: 12,
            }}
            autoCapitalize="characters"
            placeholder="DELETE"
            value={confirm}
            onChangeText={setConfirm}
            editable={!busy}
          />
          <Button
            title="Delete after 60 days"
            disabled={busy || confirm !== "DELETE"}
            onPress={() =>
              Alert.alert("Disable account now?", "You can recover within 60 days.", [
                { text: "Cancel", style: "cancel" },
                { text: "Schedule deletion", onPress: () => void close(false) },
              ])
            }
          />
          <Button
            title="Permanently delete now"
            kind="ghost"
            disabled={busy || confirm !== "DELETE"}
            onPress={() =>
              Alert.alert("Delete permanently?", "You will not be able to recover your account.", [
                { text: "Cancel", style: "cancel" },
                { text: "Delete forever", style: "destructive", onPress: () => void close(true) },
              ])
            }
          />
        </>
      )}
    </View>
  );
}
