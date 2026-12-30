export type WinterApp = "tenant" | "partner";
export type Stage = "off" | "eve" | "newYear" | "winter";
import { period } from "./clock";
export function season(now: number) {
  const p = period(now);
  const stage: Stage = !p.winter ? "off" : !p.regional ? "eve" : p.greeting ? "newYear" : "winter";
  return { stage, night: !p.day, timer: p.timer };
}

export function colors(app: WinterApp, night: boolean) {
  const partner = app === "partner";
  const [bg, card, chip, edge, ink, muted, accent, onAccent, hero, heroEnd] = night
    ? partner
      ? [
          "#130e27",
          "#231938",
          "#322348",
          "#765265",
          "#fff8ea",
          "#d6c8e8",
          "#ffcf83",
          "#27171a",
          "#482244",
          "#281641",
        ]
      : [
          "#06132c",
          "#0e2443",
          "#153158",
          "#395d80",
          "#eff7ff",
          "#bbcfe9",
          "#8cdeff",
          "#081b37",
          "#073461",
          "#172c60",
        ]
    : partner
      ? [
          "#fff4de",
          "#fffcf6",
          "#fff2d8",
          "#e6d2a6",
          "#341631",
          "#76533a",
          "#93264b",
          "#ffffff",
          "#982f4e",
          "#561637",
        ]
      : [
          "#fff5e1",
          "#fffefa",
          "#fff0dd",
          "#eacfb2",
          "#321e34",
          "#7a554e",
          "#983147",
          "#ffffff",
          "#952748",
          "#59142c",
        ];
  return { bg, card, chip, edge, ink, muted, accent, onAccent, hero, heroEnd };
}

export function field(count: number) {
  let seed = 5891;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  return Array.from({ length: count }, (_, i) => {
    const crystal = i % 7 === 0;
    const x = crystal ? (i % 2 ? 0.964 : 0.036) : 0.018 + random() * 0.964;
    return {
      crystal,
      x,
      phase: 0.025 + random() * 0.95,
      radius: crystal ? 30 + random() * 8 : 1.6 + random() * 2.8,
      side: crystal ? 3 : random() * 10 + 2,
      cycles: 1 + (i % 2),
    };
  });
}

// Position jumps at the instant the flake is transparent. Both endpoints match.
export function fall(phase: number, cycles: number, distance: number) {
  const inputRange = [0],
    outputRange = [phase * distance - 18],
    opacity = [1];
  for (let k = 1; k <= cycles; k++) {
    const split = (k - phase) / cycles;
    inputRange.push(split - 0.003, split, split + 0.003);
    outputRange.push(distance * 0.997 - 18, -18, distance * 0.003 - 18);
    opacity.push(0, 0, 0);
    inputRange.push(split + 0.006);
    outputRange.push(distance * 0.006 - 18);
    opacity.push(1);
  }
  inputRange.push(1);
  outputRange.push(outputRange[0]);
  opacity.push(1);
  return { inputRange, outputRange, opacity };
}
