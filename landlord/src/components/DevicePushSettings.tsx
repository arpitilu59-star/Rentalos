import React, { useState } from "react";
import { Linking, View } from "react-native";
import { Text } from "@/components/Text";
import { Button, Card } from "@/components/ui";
import { registerForPush, type PushStatus } from "@/lib/push";

const messages: Record<PushStatus, string> = {
  ready: "This phone is registered for notifications.",
  denied: "Allow notifications for this app in phone settings.",
  "channel-off": "Turn on RentalOS alerts in phone settings.",
  unavailable: "Open the installed app to enable phone notifications.",
  failed: "Phone registration failed. Check your connection and try again.",
};

export function DevicePushSettings() {
  const [status, setStatus] = useState<PushStatus>();
  const [busy, setBusy] = useState(false);
  const check = async () => {
    setBusy(true);
    try {
      setStatus(await registerForPush());
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <View style={{ gap: 8 }}>
        {status && <Text accessibilityLiveRegion="polite">{messages[status]}</Text>}
        <Button title="Check phone notifications" kind="ghost" busy={busy} onPress={check} />
        {(status === "denied" || status === "channel-off") && (
          <Button title="Open phone settings" kind="ghost" onPress={() => void Linking.openSettings().catch(() => setStatus("failed"))} />
        )}
      </View>
    </Card>
  );
}
