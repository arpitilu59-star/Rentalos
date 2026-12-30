import { Modal, View, FlatList, Pressable } from "react-native";
import { useState } from "react";
import { Text, TextInput } from "@/components/Text";
import { useColors } from "@/theme";
import { regions, searchRegions } from "@/lib/calling-regions";

export function CallingRegion({
  iso,
  onChange,
  disabled,
}: {
  iso: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const [shown, show] = useState(false),
    [query, search] = useState("");
  const colors = useColors();
  const selected = regions.find((r) => r.iso === iso)!;
  const close = () => {
    show(false);
    search("");
  };
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={selected.name + " " + selected.dial}
        onPress={() => show(true)}
        disabled={disabled}
        style={{
          paddingHorizontal: 10,
          justifyContent: "center",
          borderRadius: 14,
          backgroundColor: colors.bg,
          borderWidth: 1,
          borderColor: colors.border,
        }}
      >
        <Text verbatim style={{ color: colors.text, fontSize: 16 }}>
          {iso} {selected.dial} ▾
        </Text>
      </Pressable>
      <Modal animationType="slide" visible={shown} onRequestClose={close}>
        <View
          style={{
            flex: 1,
            backgroundColor: colors.bg,
            paddingHorizontal: 20,
            paddingTop: 48,
            paddingBottom: 24,
          }}
        >
          <View
            style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
          >
            <Text style={{ fontWeight: "700", fontSize: 19, color: colors.text }}>
              Country or region
            </Text>
            <Pressable accessibilityRole="button" onPress={close} style={{ padding: 14 }}>
              <Text style={{ color: colors.primary }}>Close</Text>
            </Pressable>
          </View>
          <TextInput
            accessibilityLabel="Country or calling code"
            placeholder="Search country or code"
            autoCorrect={false}
            value={query}
            onChangeText={search}
            style={{
              color: colors.text,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: colors.border,
              padding: 14,
              marginVertical: 12,
              fontSize: 16,
            }}
            placeholderTextColor={colors.muted}
          />
          <FlatList
            keyboardShouldPersistTaps="handled"
            data={searchRegions(query)}
            keyExtractor={(r) => r.iso}
            ListEmptyComponent={<Text style={{ color: colors.muted }}>No matching country</Text>}
            renderItem={({ item }) => (
              <Pressable
                accessibilityState={{ selected: iso === item.iso }}
                accessibilityRole="button"
                onPress={() => {
                  onChange(item.iso);
                  close();
                }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  minHeight: 54,
                  borderBottomWidth: 1,
                  borderColor: colors.border,
                }}
              >
                <Text verbatim style={{ flex: 1, fontSize: 16, color: colors.text }}>
                  {iso === item.iso ? "✓ " : ""}
                  {item.name}
                </Text>
                <Text verbatim style={{ fontWeight: "700", color: colors.primary }}>
                  {item.dial}
                </Text>
              </Pressable>
            )}
          />
        </View>
      </Modal>
    </>
  );
}
