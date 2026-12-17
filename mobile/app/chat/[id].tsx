import { subscribeWithSession } from "@/lib/session-channel";
import { appendChatEvent } from "@/lib/roommate-events";
import { showAlert } from "@/lib/localized-alert";
import { useT } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import React, { useEffect, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, View, Pressable } from "react-native";
import { Text, TextInput } from "@/components/Text";
import { useLocalSearchParams, Stack } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as WebBrowser from "expo-web-browser";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { api } from "@/lib/api";
import { Button, ErrorText } from "@/components/ui";
import { useColors, R } from "@/theme";

type Msg = { id: string; sender_id: string; kind: "text" | "call"; body: string; created_at: string };
type Thread = { me: string; status: string; incoming: boolean; name: string; messages: Msg[]; callUrl: string | null };

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const c = useColors();
  const qc = useQueryClient();
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    if (!id) return;
    let active = true;
    const refreshThread = () => { if (active) void qc.invalidateQueries({ queryKey: ["thread", id] }); };
    const unsubscribe = subscribeWithSession(supabase, () => {
      const channel = supabase.channel("roommate-thread-" + id)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "roommate_messages", filter: "thread_id=eq." + id }, ({ new: row }) => {
          if (!active) return;
          const current = qc.getQueryData<Thread>(["thread", id]);
          if (current?.status !== "active") return refreshThread();
          qc.setQueryData<Thread>(["thread", id], old => appendChatEvent(old, id, row));
        })
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "roommate_threads", filter: "id=eq." + id }, ({ new: row }) => {
          if (row.status !== qc.getQueryData<Thread>(["thread", id])?.status) refreshThread();
        })
        .subscribe(status => {
          if (!active) return;
          setConnected(status === "SUBSCRIBED");
          if (status === "SUBSCRIBED") refreshThread();
        });
      return () => { void supabase.removeChannel(channel); };
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [id, qc]);
  const [text, setText] = useState("");
  const list = useRef<FlatList<Msg>>(null);
  const q = useQuery({ queryKey: ["thread", id], queryFn: () => api<Thread>("roommate/thread", { threadId: id }), refetchInterval: connected ? 8000 : 4000, refetchOnReconnect: "always" });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["thread", id] }); qc.invalidateQueries({ queryKey: ["threads"] }); };
  const send = useMutation({
    mutationFn: (body: string) => api<{ message?: Msg & { thread_id: string } }>("roommate/send", { threadId: id, body }),
    onSuccess: ({ message }, sent) => {
      setText(current => current === sent ? "" : current);
      if (!message) return refresh();
      qc.setQueryData<Thread>(["thread", id], old => appendChatEvent(old, id, message));
      void qc.invalidateQueries({ queryKey: ["threads"] });
    },
  });
  const respond = useMutation({ mutationFn: (decision: string) => api("roommate/respond", { threadId: id, decision }), onSuccess: refresh });
  const call = useMutation({
    mutationFn: () => api<{ url: string }>("roommate/call", { threadId: id }),
    onSuccess: async (r) => { void Haptics.impactAsync().catch(() => {}); refresh(); await WebBrowser.openBrowserAsync(r.url); },
  });
  useEffect(() => {
    const timer = setTimeout(() => list.current?.scrollToEnd({ animated: true }), 50);
    return () => clearTimeout(timer);
  }, [q.data?.messages[q.data.messages.length - 1]?.id]);

  const d = q.data;
  const active = d?.status === "active";
  const err = q.error ?? send.error ?? respond.error ?? call.error;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={90}>
      <Stack.Screen options={{ title: d?.name ?? t("Chat"), headerRight: () => (
        <Pressable disabled={!active || call.isPending} onPress={() => call.mutate()} hitSlop={10} style={{ opacity: active ? 1 : 0.35, padding: 6 }}>
          <Ionicons name="videocam" size={26} color={c.primary} />
        </Pressable>
      ) }} />
      <FlatList
        ref={list}
        data={d?.messages ?? []}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ padding: 14, gap: 8 }}
        renderItem={({ item: m }) => {
          const mine = m.sender_id === d?.me;
          if (m.kind === "call") return (
            <Pressable disabled={!active || !d?.callUrl} onPress={() => { if (d?.callUrl) void WebBrowser.openBrowserAsync(d.callUrl).catch(() => showAlert(t("Could not open the video call."))); }} style={{ alignSelf: "center", backgroundColor: c.soft, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 99 }}>
              <Text style={{ color: c.primary, fontWeight: "700", fontSize: 12 }}>📹 {mine ? t("You started a video call. Tap to join.") : t("{name} started a video call. Tap to join.", { name: d?.name ?? "" })}</Text>
            </Pressable>
          );
          return (
            <View style={{ alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "80%", backgroundColor: mine ? c.primary : c.card, borderColor: c.border, borderWidth: mine ? 0 : 1, borderRadius: R.l, paddingHorizontal: 13, paddingVertical: 9 }}>
              <Text verbatim style={{ color: mine ? c.onPrimary : c.text, fontSize: 15 }}>{m.body}</Text>
            </View>
          );
        }}
      />
      <ErrorText error={err} />
      {d?.incoming && (
        <View style={{ padding: 12, flexDirection: "row", gap: 8, backgroundColor: c.soft }}>
          <Button title="Accept" style={{ flex: 1 }} busy={respond.isPending} onPress={() => respond.mutate("accept")} />
          <Button title="Decline" kind="ghost" style={{ flex: 1 }} onPress={() => respond.mutate("decline")} />
        </View>
      )}
      {d?.status === "pending" && !d.incoming && <Text style={{ color: c.muted, textAlign: "center", padding: 10 }}>Request bhej di gayi — accept hote hi chat khulegi.</Text>}
      {d?.status === "blocked" && <Text style={{ color: c.muted, textAlign: "center", padding: 10 }}>Yeh chat blocked hai.</Text>}
      {active && (
        <View style={{ flexDirection: "row", gap: 8, padding: 10, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.card }}>
          <TextInput value={text} onChangeText={setText} placeholder="Message…" placeholderTextColor={c.muted} maxLength={2000} multiline
            style={{ flex: 1, color: c.text, backgroundColor: c.bg, borderRadius: R.l, paddingHorizontal: 14, paddingVertical: 9, maxHeight: 110, borderWidth: 1, borderColor: c.border }} />
          <Pressable disabled={!text.trim() || send.isPending} onPress={() => send.mutate(text.trim())} style={{ width: 44, borderRadius: 22, backgroundColor: c.primary, alignItems: "center", justifyContent: "center", opacity: !text.trim() || send.isPending ? 0.5 : 1 }}>
            <Ionicons name="send" size={19} color={c.onPrimary} />
          </Pressable>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}
