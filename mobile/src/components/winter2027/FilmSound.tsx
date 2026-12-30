import React, { useEffect, useState } from "react";
import { Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { clock } from "./clock";
import { LAUNCH } from "./timeline";

// Opt-in per Home visit. The key click in the supplied soundtrack is five
// seconds into key.m4a. Never interrupt the active media session for it.
const at = LAUNCH - 5000;
export function FilmSound({ hi, night }: { hi: boolean; night: boolean }) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let player: import("expo-video").VideoPlayer | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let active = true;
    function release() {
      try {
        player?.release();
      } catch {
        /* already closed by the OS */
      }
      player = undefined;
    }
    function play(full: boolean) {
      release();
      const now = clock.now();
      const start = full ? at : now;
      const length = full ? 10850 : 2550;
      try {
        const { createVideoPlayer } = require("expo-video") as typeof import("expo-video");
        const clip = createVideoPlayer(full ? require("./key.m4a") : require("./hello.m4a"));
        player = clip;
        clip.audioMixingMode = "mixWithOthers";
        clip.volume = 0.66;
        let started = false;
        const begin = () => {
          if (!active || clip !== player || started) return;
          if (clip.status === "error") {
            release();
            setEnabled(false);
            return;
          }
          if (clip.status !== "readyToPlay") return;
          started = true;
          const elapsed = Math.max(0, clock.now() - start);
          if (elapsed >= length) {
            release();
            return;
          }
          if (elapsed > 45) clip.currentTime = elapsed / 1000;
          clip.play();
        };
        clip.addListener("statusChange", begin);
        clip.addListener("playToEnd", () => {
          if (clip !== player || !active) return;
          if (full || clock.now() >= LAUNCH) setEnabled(false);
        });
        begin();
      } catch {
        release();
        setEnabled(false);
      }
    }
    const wait = () => {
      const left = at - clock.now();
      if (left <= 0) play(true);
      else timer = setTimeout(wait, Math.min(1000, left));
    };
    const t = clock.now();
    if (t < at || t >= LAUNCH + 5850) play(false);
    if (t < LAUNCH + 5850) wait();
    return () => {
      active = false;
      clearTimeout(timer);
      release();
    };
  }, [enabled]);
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: enabled }}
      accessibilityLabel={hi ? "उत्सव की ध्वनि" : "Celebration sound"}
      onPress={() => setEnabled((current) => !current)}
      style={{
        position: "absolute",
        bottom: 16,
        right: 8,
        width: 44,
        height: 44,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 22,
        backgroundColor: night ? "#09143196" : "#fff6dfbd",
      }}
    >
      <Ionicons
        name={enabled ? "volume-high-outline" : "volume-mute-outline"}
        size={19}
        color={night ? "#ffdc91" : "#6f1b39"}
      />
    </Pressable>
  );
}
