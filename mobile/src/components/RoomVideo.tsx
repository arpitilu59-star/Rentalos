import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Image, Pressable, View } from "react-native";
import { useEvent } from "expo";
import { useIsFocused } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useQuery, type QueryClient } from "@tanstack/react-query";
import { Text } from "@/components/Text";
import { useColors } from "@/theme";
import { api } from "@/lib/api";

type Assets = { url: string | null; previewUrl: string | null; posterUrl: string | null };

export const roomVideoQuery = (roomId: string) => ({
  queryKey: ["room-video", roomId] as const,
  queryFn: () => api<Assets>("room/video", { room_id: roomId }),
  staleTime: 60000,
});

export async function warmRoomCover(client: QueryClient, roomId: string, fallback: string | null) {
  try {
    const media = await client.fetchQuery({ ...roomVideoQuery(roomId), retry: false });
    const image = media.posterUrl || fallback;
    if (AppState.currentState === "active" && image?.startsWith("https://")) await Image.prefetch(image);
  } catch {
    // A missed prefetch must never block scrolling or the visible card's own retry.
  }
}

// Only one upcoming short clip is allowed to warm. Never download the walkthrough here.
export function PreloadPreview({roomId}: {roomId:string}) {
  const {data} = useQuery({...roomVideoQuery(roomId),retry:false});
  return data?.previewUrl ? <WarmClip key={roomId} uri={data.previewUrl} /> : null;
}
function WarmClip({uri}: {uri:string}) {
  useVideoPlayer({uri, useCaching:true}, player => {
    player.muted=true;
    player.bufferOptions={preferredForwardBufferDuration:2, maxBufferBytes:1_048_576};
  });
  return null;
}

export function RoomVideo({
  url,
  preview = false,
  poster,
  active = true,
  onRefresh,
  onComplete,
}: {
  url: string;
  preview?: boolean;
  poster?: string | null;
  active?: boolean;
  onRefresh?: () => Promise<string | null>;
  onComplete?: () => void;
}) {
  const c = useColors();
  const focused = useIsFocused();
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  const [firstFrame,setFirstFrame] = useState<string>();
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState(false);
  const player = useVideoPlayer(preview ? { uri: url, useCaching: true } : url, (p) => {
    p.loop = preview;
    p.timeUpdateEventInterval = preview ? 0 : 0.25;
    p.muted = preview;
  });
  const watched = useRef(0),
    previous = useRef(0),
    complete = useRef(false);
  useEffect(() => {
    watched.current = 0;
    previous.current = 0;
    complete.current = false;
  }, [url]);
  useEffect(() => {
    if (preview || !onComplete) return;
    const progress = player.addListener("timeUpdate", ({ currentTime }) => {
      const delta = currentTime - previous.current;
      if (player.playing && delta > 0 && delta < 1) watched.current += delta;
      previous.current = currentTime;
    });
    const end = player.addListener("playToEnd", () => {
      if (
        !preview &&
        !complete.current &&
        player.duration > 0 &&
        watched.current >= player.duration - 0.75
      ) {
        complete.current = true;
        onComplete?.();
      }
    });
    return () => {
      progress.remove();
      end.remove();
    };
  }, [player, preview, onComplete]);
  const { status } = useEvent(player, "statusChange", { status: player.status });
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => setForeground(state === "active"));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!active || !focused || !foreground) player.pause();
    else if (preview && status === "readyToPlay") player.play();
  }, [active, focused, foreground, player, preview, status]);
  const failed = status === "error" || retryError;
  const retry = async () => {
    if (retrying) return;
    setRetrying(true);
    setRetryError(false);
    try {
      const fresh = onRefresh ? await onRefresh() : url;
      if (!fresh) throw new Error();
      if (fresh === url) await player.replaceAsync({ uri: fresh, useCaching: false });
    } catch {
      setRetryError(true);
    } finally {
      setRetrying(false);
    }
  };
  return (
    <View style={{ gap: 6 }}>
      {!preview && <Text style={{ color: c.text, fontWeight: "700" }}>Room video</Text>}
      <View
        style={{
          height: preview ? 170 : 260,
          overflow: "hidden",
          borderRadius: preview ? 0 : 14,
          backgroundColor: "#000",
        }}
      >
        <VideoView
          onFirstFrameRender={()=>setFirstFrame(url)}
          player={player}
          style={{ width: "100%", height: "100%" }}
          nativeControls={!preview}
          contentFit={preview ? "cover" : "contain"}
          surfaceType="textureView"
          fullscreenOptions={{ enable: !preview }}
        />
        {preview && poster && firstFrame!==url && !failed && <View pointerEvents="none" style={{position:"absolute",inset:0}}><Image source={{uri:poster}} style={{width:"100%",height:"100%"}} /></View>}
        {(status === "loading" || retrying) && (
          <ActivityIndicator
            accessibilityLabel="Loading video"
            color="#fff"
            style={{ position: "absolute", top: "45%", alignSelf: "center" }}
          />
        )}
        {failed && !retrying && (
          <View
            style={{
              position: "absolute",
              inset: 0,
              backgroundColor: "#000b",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            <Text style={{ color: "#fff" }}>Video could not load.</Text>
            <Pressable
              accessibilityRole="button"
              onPress={(e) => {
                e.stopPropagation();
                void retry();
              }}
              style={{ padding: 12 }}
            >
              <Text style={{ color: "#fff", fontWeight: "700" }}>Try again</Text>
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}

export function RoomVideoCover({
  roomId,
  active,
  fallback,
}: {
  roomId: string;
  active: boolean;
  fallback: string | null;
}) {
  const c = useColors();
  const q = useQuery({
    ...roomVideoQuery(roomId),
    enabled: active,
  });
  if (active && q.data?.previewUrl)
    return (
      <RoomVideo
        url={q.data.previewUrl}
        poster={q.data.posterUrl || fallback}
        preview
        active={active}
        onRefresh={async () => (await q.refetch({ throwOnError: true })).data?.previewUrl ?? null}
      />
    );
  const image = q.data?.posterUrl || fallback;
  return image ? (
    <Image
      source={{ uri: image }}
      style={{ height: 170, width: "100%", backgroundColor: c.soft }}
    />
  ) : (
    <View
      style={{
        height: 56,
        backgroundColor: c.soft,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ color: c.muted }}>No photo or video available</Text>
    </View>
  );
}
