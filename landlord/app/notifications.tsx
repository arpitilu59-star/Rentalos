import {openNotice} from "@/lib/open-notice";
import { DevicePushSettings } from "@/components/DevicePushSettings";
import React from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Text } from "@/components/Text";
import { useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { Button, Card, Empty, ErrorText } from "@/components/ui";
import { SkeletonList } from "@/components/Skeleton";
import { useColors, dmy } from "@/theme";

type N = {
  kind:string;id: string;
  title: string;
  body: string | null;
  link: string | null;
  created_at: string;
  read_at: string | null;
};

export default function Notifications() {
  const c = useColors();
  const router = useRouter();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["notifs"],staleTime:0,refetchInterval:20000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("myr_notifications")
        .select("id, kind, title, body, link, created_at, read_at").or("target_app.is.null,target_app.eq.landlord")
        .order("created_at", { ascending: false })
        .limit(60);
      if (error) throw new Error(error.message);
      return (data ?? []) as N[];
    },
  });
  const read = useMutation({
    mutationFn: (id: string | null) => api("notif/read", { id }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["notifs"] });
      qc.invalidateQueries({ queryKey: ["unread-count"] });
    },
  });
  const unread = (q.data ?? []).filter((n) => !n.read_at).length;
  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 10 }}
      refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => q.refetch()} />}
    >
      <DevicePushSettings />
      {unread > 0 ? (
        <Button
          kind="ghost"
          title={`Sab ${unread} padhe hue mark karein`}
          onPress={() => read.mutate(null)}
        />
      ) : null}
      <ErrorText error={q.error ?? read.error} />
      {q.isLoading ? <SkeletonList n={4} height={80} /> : null}
      {q.data && !q.data.length ? <Empty text="Abhi koi notification nahi." /> : null}
      {q.data?.map((n) => (
        <Pressable
          key={n.id}
          onPress={() => {
            if (!n.read_at) read.mutate(n.id); openNotice(n,"landlord",router);
          }}
        >
          <Card style={{ gap: 3, borderColor: n.read_at ? c.border : c.primary }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
              <Text style={{ color: c.text, fontWeight: n.read_at ? "600" : "800", flex: 1 }}>
                {n.title}
              </Text>
              {!n.read_at ? (
                <View
                  style={{
                    width: 9,
                    height: 9,
                    borderRadius: 5,
                    backgroundColor: c.primary,
                    marginTop: 5,
                  }}
                />
              ) : null}
            </View>
            {n.body ? <Text style={{ color: c.muted, fontSize: 13 }}>{n.body}</Text> : null}
            <Text style={{ color: c.muted, fontSize: 11 }}>{dmy(n.created_at)}</Text>
          </Card>
        </Pressable>
      ))}
    </ScrollView>
  );
}
