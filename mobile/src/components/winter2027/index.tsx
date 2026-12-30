import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  AppState,
  Easing,
  Image,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ViewStyle,
} from "react-native";
import { colors, fall, field, season, type WinterApp } from "./calendar";

import { Text as Title } from "@/components/Text";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { usePathname, useIsFocused } from "expo-router";
import { FilmSound } from "./FilmSound";
import { activeLanguage } from "@/lib/current-language";
import { clock as time, nextWake } from "./clock";
import { phase, appMoment, LAUNCH, APP_STORAGE_KEY } from "./timeline";

const art = {
  tenant: [require("./tenantDay.jpg"), require("./tenantNight.jpg")],
  partner: [require("./partnerDay.jpg"), require("./partnerNight.jpg")],
};
const crystal = require("./crystal.png");
const cap = require("./cap.png");
const hidden = {
  pointerEvents: "none",
  accessible: false,
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const;
type Mode = ReturnType<typeof season>;
type FX = Mode & {
  app: WinterApp;
  palette: ReturnType<typeof colors>;
  sky: number;
  clock: Animated.Value;
  moving: boolean;
  foreground: boolean;
  reveal: Animated.Value;
  glint: Animated.Value;
};
const Winter = createContext<FX | null>(null);
export const useWinter = () => useContext(Winter);

export function WinterProvider({
  app,
  children,
  paused = false,
}: {
  app: WinterApp;
  children: React.ReactNode;

  paused?: boolean;
}) {
  const [mode, setMode] = useState(() => season(time.now()));
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  const [reduce, setReduce] = useState(true);
  const [booted, setBooted] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setBooted(true), 1280);
    return () => clearTimeout(id);
  }, []);
  const clock = useRef(new Animated.Value(0)).current;
  const { stage, night, timer: counting } = mode;
  const reveal = useRef(new Animated.Value(0)).current;
  const glint = useRef(new Animated.Value(0)).current;
  const moving = booted && !paused && stage !== "off" && foreground && !reduce;

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function sync() {
      if (timer) clearTimeout(timer);
      if (!active) return;
      const now = time.now();
      const next = season(now);
      setMode((old) =>
        old.stage === next.stage && old.night === next.night && old.timer === next.timer
          ? old
          : next,
      );
      // Re-sample server time when the six minute countdown starts.
      timer = setTimeout(
        () => {
          if (!next.timer && season(time.now()).timer) refresh();
          else sync();
        },
        Math.min(nextWake(now), next.stage === "off" ? 3600000 : 60000),
      );
    }
    const refresh = () => {
      sync();
      const url = (process.env.EXPO_PUBLIC_API_URL || "https://www.rentalos.in").replace(
        /\/+$/,
        "",
      );
      void time.sync(url + "/api/ready").then(() => {
        if (AppState.currentState === "active") sync();
      });
    };
    refresh();
    const appState = AppState.addEventListener("change", (state) => {
      setForeground(state === "active");
      if (state === "active") refresh();
      else if (timer) clearTimeout(timer);
    });
    const motion = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduce);
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (active) setReduce(value);
      })
      .catch(() => {});
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      motion.remove();
      appState.remove();
    };
  }, []);
  useEffect(() => {
    if (!moving) return;
    const spin = Animated.loop(
      Animated.timing(clock, {
        duration: 32000,
        toValue: 1,
        easing: Easing.linear,
        useNativeDriver: true,
        isInteraction: false,
      }),
    );
    spin.start();
    return () => {
      spin.stop();
      clock.setValue(0);
    };
  }, [moving, clock]);
  const fx = useMemo<FX | null>(
    () =>
      stage === "off" || paused
        ? null
        : {
            stage,
            night,
            app,
            clock,
            moving,
            reveal,
            glint,
            foreground,
            timer: counting,
            palette: colors(app, night),
            sky: art[app][Number(night)],
          },
    [app, clock, moving, night, stage, reveal, glint, foreground, paused, counting],
  );
  return <Winter.Provider value={fx}>{children}</Winter.Provider>;
}

// Mount last inside a flex:1 root view, as a sibling of the navigator.
// Native modals use a separate window. Keep those clear for payment and auth.
export function WinterWeather({
  compact = false,
  quiet = false,
}: {
  compact?: boolean;
  quiet?: boolean;
}) {
  const fx = useWinter();
  const { width, height } = useWindowDimensions();
  const flakes = useMemo(
    () => field(fx?.stage === "winter" ? 22 : compact ? 38 : 48),
    [compact, fx?.stage],
  );
  if (!fx?.moving || quiet) return null;
  const { clock, night } = fx;
  const ice = night ? "#f5fbff" : "#6fafd1";
  const drift = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];
  return (
    <View {...hidden} style={[StyleSheet.absoluteFill, { overflow: "hidden", zIndex: 20 }]}>
      {fx.stage === "newYear" && <Poppers fx={fx} width={width} height={height} />}
      {flakes.map((f, i) => {
        const { inputRange, outputRange, opacity } = fall(f.phase, f.cycles, height + 72);
        const transform = [
          { translateY: clock.interpolate({ inputRange, outputRange }) },
          {
            translateX: clock.interpolate({
              inputRange: drift,
              outputRange: drift.map(
                (v) => Math.sin(v * Math.PI * 2 + f.phase * Math.PI * 2) * f.side,
              ),
            }),
          },
          { rotate: clock.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) },
        ];
        const alpha = f.crystal ? 0.61 : f.x > 0.1 && f.x < 0.9 ? 0.43 : 0.79;
        return (
          <Animated.View
            key={i}
            style={{
              position: "absolute",
              top: f.crystal ? -25 : 0,
              left: width * f.x - f.radius / 2,
              opacity: clock.interpolate({
                inputRange,
                outputRange: opacity.map((x) => x * alpha),
              }),
              transform,
            }}
          >
            {f.crystal ? (
              <Image
                source={crystal}
                style={{
                  width: f.radius,
                  height: f.radius,
                  ...(!night ? { tintColor: "#72afd0" } : {}),
                }}
              />
            ) : (
              <View
                style={{
                  width: f.radius,
                  height: f.radius,
                  borderRadius: f.radius,
                  backgroundColor: ice,
                }}
              />
            )}
          </Animated.View>
        );
      })}
      {[0.08, 0.26, 0.6, 0.83, 0.92, 0.32, 0.57, 0.76, 0.12].map((x, i) => {
        const points = Array.from({ length: 49 }, (_, n) => n / 48);
        const flashes = points.map((t) =>
          Math.pow(0.5 + 0.5 * Math.cos(t * Math.PI * 12 + i * 2.4), 6),
        );
        return (
          <Animated.Text
            key={"glow" + i}
            allowFontScaling={false}
            style={{
              position: "absolute",
              left: x * width,
              top: height * [0.21, 0.56, 0.06, 0.37, 0.75, 0.85, 0.66, 0.29, 0.91][i],
              color: night ? "#fff6cb" : "#fff",
              fontSize: i % 2 ? 14 : 19,
              textShadowColor: "#ffb541",
              textShadowRadius: 8,
              textShadowOffset: { width: 0, height: 0 },
              opacity: clock.interpolate({ inputRange: points, outputRange: flashes }),
              transform: [
                {
                  scale: clock.interpolate({
                    inputRange: points,
                    outputRange: flashes.map((v) => v * 0.86 + 0.26),
                  }),
                },
              ],
            }}
          >
            ✦
          </Animated.Text>
        );
      })}
      {[0.009, 0.2, 0.423, 0.65, 0.865].map((at, i) => {
        const inputRange = [0, at, at + 0.02, at + 0.063, at + 0.09, 1];
        return (
          <Animated.View
            key={at}
            style={{
              position: "absolute",
              top: height * [0.064, 0.42, 0.13, 0.67, 0.08][i],
              left: width * (i % 2 ? 0.72 : 0.91),
              flexDirection: "row",
              alignItems: "center",
              opacity: clock.interpolate({ inputRange, outputRange: [0, 0, 0.95, 0.65, 0, 0] }),
              transform: [
                {
                  translateX: clock.interpolate({
                    inputRange,
                    outputRange: [0, 0, -48, -150, -192, -192],
                  }),
                },
                {
                  translateY: clock.interpolate({
                    inputRange,
                    outputRange: [0, 0, 12, 38, 48, 48],
                  }),
                },
                { rotate: "-14deg" },
              ],
            }}
          >
            <Text
              style={{
                color: night ? "#ffedb8" : "#b87315",
                fontSize: 21,
                textShadowRadius: 11,
                textShadowColor: "#ffbf52",
                textShadowOffset: { width: 0, height: 0 },
              }}
              allowFontScaling={false}
            >
              ✦
            </Text>
            {[0.75, 0.58, 0.44, 0.32, 0.21, 0.13, 0.06].map((v) => (
              <View
                key={v}
                style={{
                  width: 11,
                  height: v * 1.5 + 0.45,
                  opacity: v,
                  backgroundColor: night ? "#ffe7ac" : "#d29036",
                }}
              />
            ))}
          </Animated.View>
        );
      })}
    </View>
  );
}

// Use inside a positioned card or pressable, never as a replacement for its touch target.
export function Frost({
  capSize = 0,
  side = "right",
  phase = 0,
  style,
}: {
  capSize?: number;
  side?: "left" | "right";
  phase?: number;
  style?: ViewStyle;
}) {
  const fx = useWinter();
  if (!fx) return null;
  const offset = ((phase % 8) + 8) % 8;
  const tick = Array.from({ length: 33 }, (_, i) => i / 32);
  const opacity = fx.moving
    ? fx.clock.interpolate({
        inputRange: tick,
        outputRange: tick.map(
          (t) => 0.15 + 0.85 * Math.pow(0.5 + 0.5 * Math.cos(t * 16 * Math.PI + offset * 0.79), 3),
        ),
      })
    : 0.6;
  return (
    <View {...hidden} style={[StyleSheet.absoluteFill, { overflow: "visible" }, style]}>
      <View
        style={{
          position: "absolute",
          right: phase % 2 ? "9%" : "16%",
          top: -1.8,
          width: phase % 3 ? "22%" : "32%",
          maxWidth: 62,
          height: 2.7,
          backgroundColor: "#f3fbff",
          borderRadius: 5,
          borderBottomWidth: 0.7,
          borderColor: "#9dcde4",
        }}
      >
        {[12, 36, 72].map((left, i) => (
          <View
            key={i}
            style={{
              position: "absolute",
              left: (left + "%") as `${number}%`,
              top: 1,
              width: i === 1 ? 4 : 2,
              height: i === 1 ? 5 : 3,
              borderRadius: 3,
              backgroundColor: "#effbff",
            }}
          />
        ))}
      </View>
      <Animated.Text
        allowFontScaling={false}
        style={{
          position: "absolute",
          top: -9,
          right: "13%",
          opacity,
          color: fx.night ? "#ffe389" : "#b67923",
          fontSize: 13,
        }}
      >
        ✦
      </Animated.Text>
      {capSize > 0 && fx.stage !== "winter" && (
        <Image
          source={cap}
          resizeMethod="resize"
          resizeMode="contain"
          style={{
            width: capSize,
            height: capSize,
            position: "absolute",
            top: -capSize * 0.65,
            ...(side === "left" ? { left: -3 } : { right: -3 }),
            transform: [{ rotate: side === "left" ? "-23deg" : "18deg" }],
          }}
        />
      )}
    </View>
  );
}

// Keep the effects inside the navigator's window, never above a native modal.
const decoratedRoutes = new Set([
  "/",
  "/explore",
  "/rooms",
  "/tenants",
  "/profile",
  "/saved",
  "/inbox",
  "/chat",
  "/roommates",
  "/requests",
  "/bills",
  "/money",
  "/settings",
  "/maintenance",
  "/notifications",
  "/properties",
  "/bookings",
  "/documents",
  "/meters",
]);
export function WinterRoot({ app, children }: { app: WinterApp; children: React.ReactNode }) {
  const path = usePathname();
  return (
    <WinterProvider app={app} paused={!decoratedRoutes.has(path)}>
      <View style={{ flex: 1 }}>
        {children}
        <WinterWeather compact />
      </View>
    </WinterProvider>
  );
}

export function WinterTab({ focused, children }: { focused: boolean; children: React.ReactNode }) {
  const fx = useWinter();
  return fx && focused ? (
    <View>
      {children}
      <Frost side="left" capSize={14} phase={3} />
    </View>
  ) : (
    <>{children}</>
  );
}

function Poppers({ fx, width, height }: { fx: FX; width: number; height: number }) {
  // Three cutouts share a native trajectory so the burst needs only 44 drivers.
  const colors = ["#ffd263", "#ff8077", "#80e2fa", "#fff3bf", "#f69bd7", "#a5f9d7", "#ffaf40"];
  return (
    <>
      {Array.from({ length: 44 }, (_, i) => {
        const dir = i % 2 ? 1 : -1;
        const launch = 0.14 + (i % 4 < 2 ? 0 : 0.135) + (i % 7) * 0.008;
        const peak = launch + 0.19 + (i % 5) * 0.018;
        const range = [0, launch, launch + 0.04, peak, peak + 0.075, 0.89 + (i % 6) * 0.014, 1];
        const delta = (outputRange: number[]) =>
          fx.reveal.interpolate({ inputRange: range, outputRange });
        const rise = -height * (0.35 + ((i * 7) % 23) * 0.022);
        const arc = dir * width * (0.07 + ((i * 11) % 21) * 0.024);
        return (
          <Animated.View
            key={i}
            style={{
              position: "absolute",
              height: 4,
              width: 4,
              top: height * 0.88,
              left: dir === 1 ? 0 : width - 4,
              opacity: delta([0, 0, 0.98, 1, 0.92, 0.62, 0]),
              transform: [
                {
                  translateY: delta([
                    0,
                    0,
                    rise * 0.34,
                    rise,
                    rise * 0.95,
                    height * 0.085,
                    height * 0.16,
                  ]),
                },
                {
                  translateX: delta([
                    0,
                    0,
                    arc * 0.29,
                    arc,
                    arc * 1.03,
                    arc * 1.24 + Math.sin(i) * 24,
                    arc * 1.25,
                  ]),
                },
                {
                  rotate: fx.reveal.interpolate({
                    inputRange: [0, 1],
                    outputRange: ["0deg", (i % 3 ? -1 : 1) * (460 + i * 11) + "deg"],
                  }),
                },
              ],
            }}
          >
            {[0, 1, 2].map((j) => (
              <View
                key={j}
                style={{
                  position: "absolute",
                  top: j === 0 ? 0 : j === 1 ? 12 : -15,
                  left: j === 0 ? 0 : j === 1 ? -10 : 9,
                  width: j === 1 ? 3 : 5,
                  height: j === 1 ? 16 : j === 2 ? 6 : 10,
                  borderRadius: 1,
                  backgroundColor: colors[(i * 3 + j) % colors.length],
                  transform: [{ rotate: j * 56 + i * 17 + "deg" }],
                }}
              />
            ))}
          </Animated.View>
        );
      })}
    </>
  );
}

function sway(fx: FX, phase: number, amplitude: number) {
  if (!fx.moving) return "0deg";
  const inputRange = Array.from({ length: 65 }, (_, i) => i / 64);
  return fx.clock.interpolate({
    inputRange,
    outputRange: inputRange.map(
      (t) => (amplitude * Math.sin(2 * Math.PI * t * (6 + (phase % 2)) + phase)).toFixed(2) + "deg",
    ),
  });
}
function KeyCharm({ fx }: { fx: FX }) {
  const turn = fx.reveal.interpolate({
    inputRange: [0, 0.064, 0.1, 0.12, 1],
    outputRange: ["0deg", "-66deg", "10deg", "0deg", "0deg"],
  });
  return (
    <Animated.View
      {...hidden}
      style={{
        position: "absolute",
        top: -70,
        right: 42,
        height: 140,
        paddingTop: 70,
        alignItems: "center",
        transform: [{ rotate: sway(fx, 3, 9) }],
      }}
    >
      <View style={{ width: 1, height: 12, backgroundColor: "#e6b24c" }} />
      <Animated.View
        style={{
          height: 100,
          marginTop: -50,
          justifyContent: "flex-end",
          transform: [{ rotate: turn }],
        }}
      >
        <Image
          style={{ width: 26, height: 50 }}
          source={require("./RentalOS-Key.png")}
          resizeMode="contain"
        />
      </Animated.View>
      <Animated.Text
        allowFontScaling={false}
        style={{
          position: "absolute",
          top: 10,
          right: -6,
          fontSize: 21,
          color: "#fff5ba",
          opacity: fx.glint,
        }}
      >
        ✦
      </Animated.Text>
    </Animated.View>
  );
}

// Both crops meet on the same pixel row beneath the navigation header.
export function WinterHeader() {
  const fx = useWinter();
  if (!fx) return null;
  return (
    <View
      {...hidden}
      style={[StyleSheet.absoluteFill, { backgroundColor: fx.palette.bg, overflow: "hidden" }]}
    >
      <View style={{ position: "absolute", width: "100%", height: "100%", bottom: 0 }}>
        <Image source={fx.sky} resizeMode="stretch" style={{ width: "100%", height: "490%" }} />
      </View>
    </View>
  );
}
function WinterSky({ fx }: { fx: FX }) {
  const lights =
    fx.app === "tenant"
      ? [
          [0.8, 0.74],
          [0.66, 0.73],
          [0.68, 0.51],
          [0.89, 0.53],
        ]
      : [
          [0.85, 0.82],
          [0.86, 0.66],
          [0.86, 0.49],
          [0.86, 0.34],
          [0.94, 0.19],
        ];
  return (
    <View
      {...hidden}
      style={[StyleSheet.absoluteFill, { overflow: "hidden", backgroundColor: fx.palette.bg }]}
    >
      <View style={{ position: "absolute", width: "100%", aspectRatio: 2.14, bottom: 0 }}>
        <Image source={fx.sky} style={{ width: "100%", height: "100%" }} resizeMode="stretch" />
        {fx.stage === "newYear" && fx.moving && (
          <>
            {[
              ...Array.from({ length: 10 }, (_, i) => [
                0.61 + i * 0.02,
                0.29 + 0.045 * i - 0.14 * Math.sin((Math.PI * i) / 9),
              ]),
              ...lights,
            ].map(([x, y], i) => {
              const trail = i < 10,
                start = trail ? 0.026 + i * 0.012 : 0.15 + (i - 10) * 0.019;
              return (
                <Animated.View
                  key={i}
                  style={{
                    position: "absolute",
                    left: (100 * x + "%") as `${number}%`,
                    top: (100 * y + "%") as `${number}%`,
                    marginLeft: trail ? -2 : -7,
                    marginTop: trail ? -2 : -6,
                    width: trail ? 4 : 15,
                    height: trail ? 4 : 13,
                    backgroundColor: "#ffdf86",
                    borderRadius: trail ? 2 : 4,
                    opacity: fx.reveal.interpolate({
                      inputRange: [0, start, start + 0.02, start + (trail ? 0.055 : 0.26), 1],
                      outputRange: [0, 0, 0.94, trail ? 0 : 0.26, 0],
                    }),
                  }}
                />
              );
            })}
          </>
        )}
        {fx.moving && fx.stage !== "winter" && (
          <>
            <Burst phase={0.15} x="65%" y="43%" r={23} />
            <Burst phase={0.51} x="90%" y="40%" r={19} />
            <Burst phase={0.78} x="77%" y="32%" r={15} />
          </>
        )}
      </View>
    </View>
  );
}

function Countdown({ fx, hi }: { fx: FX; hi: boolean }) {
  const [now, setNow] = useState(time.now);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function update() {
      const t = time.now(),
        remaining = LAUNCH - t;
      setNow(t);
      if (remaining > 0) {
        fx.glint.setValue(remaining <= 2000 ? 1 : 0);
        timer = setTimeout(update, Math.max(1, remaining % 1000 || 1000));
      }
    }
    update();
    return () => {
      clearTimeout(timer);
      fx.glint.setValue(0);
    };
  }, [fx]);
  return (
    <View accessibilityRole="timer" accessibilityLiveRegion="none">
      <Title verbatim style={{ color: fx.palette.ink, fontWeight: "700" }}>
        {hi ? "नए साल में शेष" : "New Year in"}
      </Title>
      <Title
        verbatim
        style={{
          color: fx.palette.accent,
          fontSize: 37,
          fontWeight: "600",
          letterSpacing: -1,
          fontVariant: ["tabular-nums"],
        }}
      >
        {phase(now).app.clock ?? "00:00"}
      </Title>
    </View>
  );
}

let playedInMemory = false;
function useCelebration(fx: FX | null, visible: boolean) {
  const focused = useIsFocused();
  const watching = useRef(false);
  const [played, setPlayed] = useState<boolean | null>(null);
  const safe = !!(visible && focused && fx?.foreground);
  useEffect(() => {
    if (!fx || played !== null || (!fx.timer && fx.stage !== "newYear")) return;
    let mounted = true;
    AsyncStorage.getItem(APP_STORAGE_KEY)
      .then((value) => {
        if (mounted) setPlayed(value !== null);
      })
      .catch(() => {
        if (mounted) setPlayed(true);
      });
    return () => {
      mounted = false;
    };
  }, [fx, played]);
  const stage = fx?.stage,
    moving = fx?.moving,
    animation = fx?.reveal;
  useEffect(() => {
    if (!safe) {
      watching.current = false;
      return;
    }
    if (stage === "eve") {
      watching.current = true;
      return;
    }
    if (!animation || !moving || playedInMemory || stage !== "newYear") return;
    let driver: Animated.CompositeAnimation | undefined;
    const frame = requestAnimationFrame(() => {
      const now = time.now();
      const moment = appMoment(now, safe, watching.current, played);
      if (moment === "none" || playedInMemory || AppState.currentState !== "active") return;
      const live = moment === "live",
        elapsed = live ? now - LAUNCH : 0;
      playedInMemory = true;
      animation.setValue(elapsed / 5850);
      driver = Animated.timing(animation, {
        toValue: 1,
        duration: live ? 5850 - elapsed : 2550,
        easing: Easing.linear,
        isInteraction: false,
        useNativeDriver: true,
      });
      driver.start();
      void AsyncStorage.setItem(APP_STORAGE_KEY, "1").catch(() => {});
    });
    return () => {
      cancelAnimationFrame(frame);
      driver?.stop();
      animation.setValue(0);
    };
  }, [safe, stage, moving, animation, played]);
  return safe;
}

export function WinterGreeting({
  children,
  visible,
}: {
  children: React.ReactNode;
  visible: boolean;
}) {
  const fx = useWinter();
  const safe = useCelebration(fx, visible);
  const { width, fontScale } = useWindowDimensions();
  const hi = activeLanguage() === "hi";
  if (!fx) return <View>{children}</View>;
  const stacked = fontScale > 1.22 || width < 305;
  const small = width < 370;
  const inset = width * 0.372;
  return (
    <View
      style={{
        minHeight: Math.max(124, inset),
        marginHorizontal: -14,
        marginBottom: -27,
        justifyContent: "center",
        paddingBottom: stacked ? inset * 0.72 : 17,
        paddingLeft: 17,
        paddingTop: 4,
        paddingRight: stacked ? 16 : small ? "50%" : "54%",
      }}
    >
      <WinterSky fx={fx} />
      <View style={{ alignSelf: "flex-start", maxWidth: "100%", gap: 2 }}>
        {children}
        {fx.timer && fx.foreground ? (
          <Countdown fx={fx} hi={hi} />
        ) : (
          fx.stage === "newYear" && (
            <>
              <Title
                verbatim
                style={{
                  fontWeight: "700",
                  fontSize: small ? 15 : 17,
                  letterSpacing: -0.5,
                  color: fx.palette.ink,
                }}
              >
                {hi ? "नव वर्ष की शुभकामनाएँ" : "Happy New Year"}
              </Title>
              <Title
                verbatim
                editorial
                allowFontScaling={false}
                style={{
                  fontSize: small ? 41 : 50,
                  lineHeight: small ? 54 : 62,
                  letterSpacing: -2.6,

                  color: fx.night ? "#ffe39a" : "#80203a",
                }}
              >
                2027
              </Title>
            </>
          )
        )}
      </View>
      {safe && (fx.timer || fx.stage === "newYear") && <FilmSound hi={hi} night={fx.night} />}
    </View>
  );
}
export function RentTrim() {
  const fx = useWinter();
  const { width, fontScale } = useWindowDimensions();
  if (!fx) return null;
  return (
    <>
      <View {...hidden} style={[StyleSheet.absoluteFill, { overflow: "hidden", borderRadius: 19 }]}>
        {[122, 154, 188, 228].map((d) => (
          <View
            key={d}
            style={{
              position: "absolute",
              width: d,
              height: d,
              borderRadius: d / 2,
              right: 24 - d / 2,
              top: 8 - d / 2,
              borderWidth: 1,
              borderColor: "#ffda8d1c",
            }}
          />
        ))}
      </View>
      <Frost phase={6} />
      <View {...hidden} style={{ position: "absolute", top: 0, left: 4, width: 82 }}>
        <Frost phase={3} />
      </View>
      {width >= 316 && fontScale <= 1.15 && (
        <>
          <HangingSnow right={73} length={10} size={31} />
          <KeyCharm fx={fx} />
          <HangingSnow right={10} length={28} size={35} />
          <HangingSnow right={6} length={8} size={11} star />
        </>
      )}
    </>
  );
}
export function PressSpark({ pressed }: { pressed: boolean }) {
  const fx = useWinter();
  return fx && pressed ? (
    <Text
      {...hidden}
      allowFontScaling={false}
      style={{ position: "absolute", right: 5, top: 2, color: "#ffcc76", fontSize: 14 }}
    >
      ✦
    </Text>
  ) : null;
}

function Burst({ phase, x, y, r }: { phase: number; x: `${number}%`; y: `${number}%`; r: number }) {
  const fx = useWinter();
  if (!fx?.moving) return null;
  // Five staggered cycles use the shared 32-second native clock. Unlike
  // the once-only welcome burst, this restarts after foregrounding.
  const ticks = [0],
    alpha = [0],
    sizes = [0.01];
  for (let k = 0; k < 5; k++) {
    ticks.push(...[0, 0.038, 0.12, 0.2].map((t) => (k + phase + t) / 5));
    alpha.push(0, 1, 0.7, 0);
    sizes.push(0.01, 0.54, 1, 1.27);
  }
  ticks.push(1);
  alpha.push(0);
  sizes.push(0.01);
  const opacity = fx.clock.interpolate({ inputRange: ticks, outputRange: alpha });
  const scale = fx.clock.interpolate({ inputRange: ticks, outputRange: sizes });
  return (
    <Animated.View
      {...hidden}
      style={{ position: "absolute", left: x, top: y, opacity, transform: [{ scale }] }}
    >
      {Array.from({ length: 16 }, (_, i) => (
        <View
          key={i}
          style={{
            position: "absolute",
            left: -1,
            top: -r,
            height: r * 2,
            width: 2,
            transform: [{ rotate: i * 22.5 + "deg" }],
          }}
        >
          <View
            style={{
              marginTop: i % 2 ? 1 : r * 0.28,
              borderRadius: 1,
              height: i % 2 ? 7 : 5,
              width: 1.5,
              backgroundColor: i % 3 ? (fx.night ? "#ffe4a3" : "#c4452a") : "#ffffff",
            }}
          />
        </View>
      ))}
    </Animated.View>
  );
}

// Inside a relative positioned button, under its original label.
export function GoldSweep({ radius = 12 }: { radius?: number }) {
  const fx = useWinter();
  const [width, setWidth] = useState(0);
  if (!fx?.moving) return null;
  const times = [0],
    positions = [-56];
  for (let i = 0; i < 6; i++) {
    times.push((i + 0.04) / 6, (i + 0.32) / 6, (i + 0.36) / 6, (i + 1) / 6);
    positions.push(-56, width + 56, width + 56, -56);
  }
  return (
    <View
      {...hidden}
      style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden" }]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      {width > 0 && (
        <Animated.View
          style={{
            position: "absolute",
            top: "-30%",
            height: "160%",
            flexDirection: "row",
            opacity: fx.clock.interpolate({
              inputRange: times,
              outputRange: times.map((_, i) => (i % 4 === 1 || i % 4 === 2 ? 1 : 0)),
            }),
            transform: [
              { translateX: fx.clock.interpolate({ inputRange: times, outputRange: positions }) },
              { rotate: "18deg" },
            ],
          }}
        >
          {[0.03, 0.08, 0.15, 0.25, 0.3, 0.14, 0.07, 0.02].map((alpha, i) => (
            <View key={i} style={{ width: 6, backgroundColor: "#ffffff", opacity: alpha }} />
          ))}
        </Animated.View>
      )}
    </View>
  );
}

export function HangingSnow({
  right,
  length,
  size = 20,
  star = false,
}: {
  right: number;
  length: number;
  size?: number;
  star?: boolean;
}) {
  const fx = useWinter();
  if (!fx) return null;
  const rotate = sway(fx, right, star ? 16 : 11);
  const tone = star ? "#ffda7e" : fx.app === "partner" ? "#fff1db" : "#d5f1ff";
  return (
    <Animated.View
      {...hidden}
      style={{
        position: "absolute",
        right,
        top: -(length + size + 2),
        height: (length + size + 2) * 2,
        alignItems: "center",
        transform: [{ rotate }],
      }}
    >
      <View
        style={{ marginTop: length + size + 2, height: length, width: 1, backgroundColor: tone }}
      />
      {star ? (
        <Text
          allowFontScaling={false}
          style={{
            fontSize: size,
            color: tone,
            lineHeight: size + 2,
            textShadowColor: "#ffdf9966",
            textShadowRadius: 4,
            textShadowOffset: { width: 0, height: 0 },
          }}
        >
          ✧
        </Text>
      ) : (
        <Image source={crystal} style={{ width: size, height: size }} />
      )}
    </Animated.View>
  );
}
