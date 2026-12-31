import { useEffect, useRef } from "react";
import { clock } from "./clock";
export function Weather({
  night,
  moment,
  quiet = false,
  interactive = false,
}: {
  quiet?: boolean;
  interactive?: boolean;
  night: boolean;
  moment: { kind: "welcome" | "live"; start: number } | null;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const node = ref.current!,
      ctx = node.getContext("2d");
    if (!ctx) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0,
      last = 0,
      w = 0,
      h = 0;
    function resize() {
      w = innerWidth;
      h = innerHeight;
      const ratio = Math.min(1.5, devicePixelRatio || 1);
      node.width = w * ratio;
      node.height = h * ratio;
      ctx!.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    resize();
    const crystal = new Image();
    // Cache the blue edge once. A white crystal would disappear on a light card.
    const edged = document.createElement("canvas");
    edged.width = edged.height = 120;
    const ink = edged.getContext("2d");
    let outlined = false;
    if (interactive && !night && ink)
      crystal.onload = () => {
        ink.drawImage(crystal, 6, 6, 108, 108);
        ink.globalCompositeOperation = "source-in";
        ink.fillStyle = "#28699c";
        ink.fillRect(0, 0, 120, 120);
        ink.globalCompositeOperation = "source-over";
        ink.drawImage(crystal, 5, 3, 108, 108);
        outlined = true;
      };
    crystal.src = "/season27/crystal.png";
    const clearings: { x: number; y: number; start: number }[] = [];
    function clearAt(e: PointerEvent) {
      if (!interactive || reduce.matches || !e.isPrimary || e.button !== 0) return;
      if (clearings.length >= 5) clearings.shift();
      clearings.push({ x: e.clientX, y: e.clientY, start: performance.now() });
    }
    const flakes = Array.from(
      { length: quiet ? (w < 600 ? 18 : 36) : w < 600 ? 46 : 96 },
      (_, i) => ({
        x:
          i % 7 === 0
            ? [
                0.031, 0.83, 0.97, 0.34, 0.72, 0.045, 0.56, 0.91, 0.19, 0.64, 0.98, 0.028, 0.48,
                0.78,
              ][i / 7]
            : Math.random(),
        y: Math.random(),
        r: 0.7 + Math.random() * 1.6,
        v: 12 + Math.random() * 17,
      }),
    );
    const foil = ["#ffe7a0", "#fffdf2", "#ff747e", "#80e2fa", "#ffb644", "#f69bd7", "#a5f9d7"];
    // Normalized paths survive a resize. No particles are allocated on ordinary visits.
    const pop = Array.from({ length: !moment ? 0 : w < 600 ? 208 : 384 }, (_, i) => ({
      dx: 0.065 + Math.random() * 0.66,
      dy: 0.35 + Math.random() * 0.64,
      lag: (i % 5 < 3 ? 0 : 0.57) + Math.random() * 0.23,
      spin: (3 + Math.random() * 7) * (i % 3 ? 1 : -1),
      size: 0.72 + Math.random() * 0.66,
      color: foil[i % foil.length],
    }));
    function draw(at: number) {
      const c = ctx!;
      frame = requestAnimationFrame(draw);
      if (at - last < (moment ? 24 : 41)) return;
      last = at;
      c.clearRect(0, 0, w, h);
      const t = at / (quiet ? 1800 : 1000);
      const drift = interactive ? t * 0.73 : t;
      flakes.forEach(({ x, y, r, v }, i) => {
        const a = w * x + Math.sin(drift * 0.57 + i) * 13,
          b = ((h * y + drift * v) % (h + 60)) - 30;
        c.globalAlpha = x > 0.16 && x < 0.84 ? 0.49 : 0.9;
        c.fillStyle = night ? "#fffbec" : interactive ? "#4f8cb9" : "#a9d6ed";
        if (i % 7 === 0) {
          const size = w < 700 ? (i % 2 ? 30 : 38) : i % 2 ? 36 : 46;
          const radius = size / 2;
          // Keep large branches subtle over reading areas and the floating timer.
          c.globalAlpha =
            b < 78 || (a > w - 190 && b > h - 184) ? 0.14 : x < 0.076 || x > 0.66 ? 0.79 : 0.32;
          if (interactive && x > 0.08 && x < 0.92) c.globalAlpha *= quiet ? 0.32 : 0.5;
          c.save();
          c.translate(Math.min(w - radius, Math.max(radius, a)), b);
          c.rotate(drift * 0.19 + i);
          if (crystal.naturalWidth) {
            c.drawImage(outlined && !night ? edged : crystal, -radius, -radius, size, size);
          } else {
            c.font = size + "px serif";
            c.textAlign = "center";
            c.textBaseline = "middle";
            c.fillText("❄︎", 0, 0);
          }
          c.restore();
        } else {
          c.beginPath();
          c.arc(a, b, r, 0, Math.PI * 2);
          c.fill();
        }
      });
      // Only erase the decorative canvas. Links, scroll and text selection stay native.
      if (clearings.length) {
        c.save();
        for (let i = clearings.length - 1; i >= 0; i--) {
          const { x, y, start } = clearings[i];
          const age = Math.max(0, at - start);
          if (age >= 2600) {
            clearings.splice(i, 1);
            continue;
          }
          const ripple = Math.min(1, age / 430);
          const radius = 22 + (w < 600 ? 110 : 182) * (1 - (1 - ripple) ** 3);
          c.globalCompositeOperation = "destination-out";
          c.globalAlpha = Math.min(1, (2600 - age) / 950);
          const fade = c.createRadialGradient(x, y, 0, x, y, radius);
          fade.addColorStop(0, "#000");
          fade.addColorStop(0.76, "#000");
          fade.addColorStop(1, "#0000");
          c.fillStyle = fade;
          c.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
          if (ripple < 1) {
            c.globalCompositeOperation = "source-over";
            c.strokeStyle = night ? "#f6d39d" : "#256593";
            c.globalAlpha = (1 - ripple) ** 2 * 0.4;
            c.lineWidth = 1.5;
            c.beginPath();
            c.arc(x, y, 6 + 46 * ripple, 0, Math.PI * 2);
            c.stroke();
          }
        }
        c.restore();
      }
      if (quiet || (interactive && !night)) return;
      // Comets and glints share the snowfall canvas and its pause/reduce lifecycle.
      function shine(x: number, y: number, r: number, a: number) {
        c.globalAlpha = a;
        const halo = c.createRadialGradient(x, y, 0, x, y, r * 1.8);
        halo.addColorStop(0, "#fffadf");
        halo.addColorStop(0.18, "#ffdf8baf");
        halo.addColorStop(1, "#ffc66400");
        c.fillStyle = halo;
        c.fillRect(x - r * 2, y - r * 2, r * 4, r * 4);
        c.fillStyle = night ? "#fffce2" : "#fffcda";
        c.beginPath();
        c.moveTo(x, y - r * 1.35);
        for (const side of [1, -1]) {
          c.quadraticCurveTo(x, y, x + side * r, y);
          c.quadraticCurveTo(x, y, x, y + side * r * 1.35);
        }
        c.fill();
      }
      for (let n = 0; n < (interactive ? 0 : w < 600 ? 6 : 14); n++) {
        const amount = Math.max(0, Math.cos(t * 2.1 + n * 3.4));
        if (amount > 0.2)
          shine(
            (w * ((n * 47 + 14) % 100)) / 100,
            (h * ((n * 31 + 11) % 100)) / 100,
            (4 + (n % 5)) * amount,
            amount * 0.85,
          );
      }
      const pass = Math.floor((drift + 0.55) / 6.2);
      const progress = ((drift + 0.55) % 6.2) / 2.85;
      if (progress < 1) {
        const a = Math.sin(progress * Math.PI) ** 0.65;
        const x = w * (0.94 - 0.47 * progress - (pass % 2) * 0.23);
        const y = h * (0.11 + (pass % 3) * 0.18) + w * 0.17 * progress;
        const length = Math.min(172, w * 0.26);
        const g = c.createLinearGradient(x, y, x + length, y - length * 0.36);
        g.addColorStop(0, "#fff8c4");
        g.addColorStop(0.35, "#ffd88aac");
        g.addColorStop(1, "#ffcd7300");
        c.globalAlpha = a;
        c.strokeStyle = g;
        c.lineWidth = 2.1;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + length, y - length * 0.36);
        c.stroke();
        c.fillStyle = "#ffedac";
        for (let n = 0; n < 16; n++) {
          const u = (n + 1) / 17;
          c.globalAlpha = a * (1 - u);
          c.fillRect(
            x + u * length,
            y - u * length * 0.36 + u * 9 * Math.sin(33 * u + t * 6),
            2,
            2,
          );
        }
        shine(x, y, 14, a);
      }
      if (!moment) return;
      const live = moment.kind === "live",
        a = (clock.now() - moment.start) / 1000,
        elapsed = a - (live ? 2.35 : 0);
      if (live && a < 2.7) {
        // Gather glitter along the roof, window and letterform of the brand.
        const outline = [
          [0, 33],
          [44, 0],
          [91, 33],
          [25, 33],
          [25, 93],
          [8, 93],
          [8, 41],
          [42, 41],
          [70, 41],
          [82, 53],
          [70, 66],
          [57, 66],
          [87, 95],
          [63, 95],
          [41, 65],
        ];
        const s = Math.min(w, h) * 0.00235;
        for (let i = 0; i < 330; i++) {
          const j = i % (outline.length - 1),
            p = outline[j],
            q = outline[j + 1],
            u = (i % 47) / 47;
          const mix = Math.pow(Math.max(0, 1 - a / 1.95), 2);
          const x =
            w * 0.5 + (p[0] * (1 - u) + q[0] * u - 45) * s + Math.sin(i * 11) * w * 0.52 * mix;
          const y =
            h * 0.5 + (p[1] * (1 - u) + q[1] * u - 47) * s + Math.cos(i * 8) * h * 0.65 * mix;
          c.fillStyle = "#ffe098";
          c.globalAlpha = Math.min(1, (2.7 - a) * 2);
          c.fillRect(x + Math.sin(13 * i) * 3, y + Math.cos(37 * i) * 3, 1.9, 1.9);
        }
      }
      pop.forEach(({ dx, dy, lag, color, spin, size }, i) => {
        const age = (live ? elapsed : elapsed * 1.38) - lag;
        if (age <= 0 || age >= 2.95) return;
        const travel = dx * (1 - Math.exp(-1.7 * age));
        const x = w * (i % 2 ? 1 - travel : travel) + Math.sin(i + age * 5) * age * 7;
        const y = h * (0.97 - dy * (1 - Math.exp(-3.4 * age)) + 0.118 * age * age);
        if (y > h + 30) return;
        c.save();
        c.globalAlpha =
          Math.min(1, (2.95 - age) * 2) *
          (Math.abs(x / w - 0.5) < 0.18 && Math.abs(y / h - 0.5) < 0.14 ? 0.35 : 1);
        c.translate(x, y);
        c.rotate(age * spin + i);
        const sheen = Math.cos(i + age * spin * 1.66);
        c.scale(size * (0.22 + 0.78 * Math.abs(sheen)), size);
        const paint = i % 3 === 0 && sheen > 0.5 ? "#fff7db" : color;
        if (i % 6 === 0) {
          c.strokeStyle = paint;
          c.lineWidth = 3;
          c.beginPath();
          c.moveTo(0, -13);
          c.bezierCurveTo(13, -5, -12, 4, 1, 13);
          c.stroke();
        } else {
          c.fillStyle = paint;
          const length = i % 3 === 0 ? 18 : i % 3 === 1 ? 10 : 6;
          c.fillRect(-2.6, -length / 2, 5.2, length);
        }
        c.restore();
      });
      if (live)
        for (let k = 0; k < 2; k++) {
          const age = elapsed - 0.24 - k * 0.68;
          if (age < 0 || age > 1.5) continue;
          for (let i = 0; i < 44; i++) {
            const r = (1 - Math.exp(-age * 2)) * Math.min(w, h) * (0.12 + (i % 4) * 0.025);
            c.globalAlpha = 1 - age / 1.5;
            c.fillStyle = foil[i % 5];
            c.fillRect(
              w * (k ? 0.79 : 0.2) + Math.cos(i * 2.4) * r,
              h * (k ? 0.19 : 0.28) + Math.sin(i * 2.4) * r + age * age * 16,
              3,
              3,
            );
          }
        }
    }
    function resume() {
      cancelAnimationFrame(frame);
      ctx!.clearRect(0, 0, w, h);
      if (!document.hidden && !reduce.matches) frame = requestAnimationFrame(draw);
    }
    resume();
    if (interactive)
      window.addEventListener("pointerdown", clearAt, { passive: true, capture: true });
    window.addEventListener("resize", resize);
    reduce.addEventListener("change", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      cancelAnimationFrame(frame);
      crystal.onload = null;
      window.removeEventListener("pointerdown", clearAt, true);
      window.removeEventListener("resize", resize);
      reduce.removeEventListener("change", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [night, moment, quiet, interactive]);
  return (
    <canvas
      className="ros-weather"
      style={quiet ? { opacity: interactive ? 0.8 : 0.55, zIndex: 20 } : undefined}
      ref={ref}
      aria-hidden="true"
    />
  );
}
