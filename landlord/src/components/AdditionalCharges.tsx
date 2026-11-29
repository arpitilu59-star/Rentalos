import React, { useState } from "react";
import { Modal, ScrollView, View, Pressable, KeyboardAvoidingView, Platform } from "react-native";
import { Text } from "@/components/Text";
import { Button, Card } from "@/components/ui";
import { Field } from "@/lib/ui2";
import { useColors, inr } from "@/theme";

export type AdditionalCharge = { label: string; amount: number };
export function AdditionalCharges({
  value,
  onChange,
}: {
  value: AdditionalCharge[];
  onChange: (rows: AdditionalCharge[]) => void;
}) {
  const c = useColors();
  const [editing, setEditing] = useState<number | null>(null);
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const open = (i: number) => {
    setEditing(i);
    setLabel(value[i]?.label ?? "");
    setAmount(value[i]?.amount?.toString() ?? "");
    setError("");
  };
  const save = () => {
    const number = Number(amount);
    if (
      !label.trim() ||
      !amount.trim() ||
      !Number.isFinite(number) ||
      number < 0 ||
      number > 1000000 ||
      Math.abs(number * 100 - Math.round(number * 100)) > 0.000001
    ) {
      setError("Enter a charge name and a valid amount (up to two decimals).");
      return;
    }
    if (
      value.some(
        (row, i) => i !== editing && row.label.toLowerCase() === label.trim().toLowerCase(),
      )
    ) {
      setError("Each charge needs a different name.");
      return;
    }
    const next = [...value];
    next[editing!] = { label: label.trim(), amount: number };
    onChange(next);
    setEditing(null);
  };
  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ color: c.text, fontWeight: "700", fontSize: 16 }}>Additional charges</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add additional charge"
          disabled={value.length >= 50}
          onPress={() => open(value.length)}
          style={{
            borderRadius: 24,
            backgroundColor: c.primary,
            width: 48,
            height: 48,
            justifyContent: "center",
            alignItems: "center",
          }}
        >
          <Text style={{ fontSize: 26, color: c.onPrimary }}>+</Text>
        </Pressable>
      </View>
      <Text style={{ color: c.muted, fontSize: 12 }}>
        Monthly charges for this room, added to each new bill.
      </Text>
      {value.map((row, i) => (
        <View key={i} style={{ gap: 4, borderTopWidth: 1, borderColor: c.border, paddingTop: 10 }}>
          <Text style={{ color: c.text }}>
            {row.label} · {inr(row.amount)}
          </Text>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <Button kind="ghost" title="Edit" onPress={() => open(i)} />
            <Button
              kind="ghost"
              title="Remove"
              onPress={() => onChange(value.filter((_, j) => j !== i))}
            />
          </View>
        </View>
      ))}
      <Modal
        visible={editing !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setEditing(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={{
            flex: 1,
            justifyContent: "center",
            padding: 20,
            backgroundColor: "rgba(0,0,0,0.45)",
          }}
        >
          <Card>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={{ fontSize: 21, color: c.text, fontWeight: "700", marginBottom: 18 }}>
                Additional charge
              </Text>
              <View style={{ flexDirection: "row", gap: 12 }}>
                <View style={{ flex: 1.4 }}>
                  <Field label="Charging for" value={label} onChange={setLabel} maxLength={80} />
                </View>
                <View style={{ flex: 1 }}>
                  <Field
                    label="Amount (₹)"
                    value={amount}
                    onChange={setAmount}
                    keyboard="numeric"
                  />
                </View>
              </View>
              {!!error && (
                <Text accessibilityRole="alert" style={{ color: c.danger, marginVertical: 10 }}>
                  {error}
                </Text>
              )}
              <View style={{ gap: 10, marginTop: 18 }}>
                <Button title="Save charge" onPress={save} />
                <Button kind="ghost" title="Cancel" onPress={() => setEditing(null)} />
              </View>
            </ScrollView>
          </Card>
        </KeyboardAvoidingView>
      </Modal>
    </Card>
  );
}
