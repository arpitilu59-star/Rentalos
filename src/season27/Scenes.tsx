import { useEffect, useLayoutEffect, useState } from "react";
import { usePeriod } from "./web";
export const homes = [
  {
    label: "Jaipur, Rajasthan",
    name: "after",
    focus: 76,
    day: ["#fff6e6", "#792f15"],
    night: ["#051a26", "#ffdc92"],
  },
  {
    label: "Dal Lake, Jammu & Kashmir",
    name: "Kashmir",
    focus: 79,
    day: ["#ecf6ff", "#12488b"],
    night: ["#071737", "#97e3ff"],
  },
  {
    label: "Ziro Valley, Arunachal Pradesh",
    name: "Arunachal",
    focus: 78,
    day: ["#fcf0f3", "#712752"],
    night: ["#1f102e", "#ffbbcd"],
  },
  {
    label: "Kerala backwaters",
    name: "Kerala",
    focus: 81,
    day: ["#f0f9eb", "#075b48"],
    night: ["#011f24", "#82edd0"],
  },
];
const path = (name: string) =>
  "/season27/" + name + (window.innerWidth < 700 ? "-sm" : "") + ".webp";
const cache = new Map<string, Promise<boolean>>();
function decode(url: string) {
  if (!cache.has(url)) {
    const img = new Image();
    img.src = url;
    const done = img.decode
      ? img.decode()
      : new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
        });
    cache.set(
      url,
      done.then(
        () => true,
        () => {
          cache.delete(url);
          return false;
        },
      ),
    );
  }
  return cache.get(url)!;
}
export function useScenes(index: number) {
  const p = usePeriod();
  const [compact, setCompact] = useState(false);
  const [images, show] = useState<Record<string, string>>({});

  const [painted, paint] = useState(0);
  const regional = p.regional;
  const names = regional
    ? homes.map((h) => h.label)
    : [
        "Sunlit bedroom",
        "Shared room",
        "Living room",
        ...(p.winter ? [p.day ? "Sunrise apartments" : "Moonlit cottage"] : []),
      ];
  const item = (i: number) =>
    regional ? homes[i].name + (p.day ? "Day" : "Night") : i === 3 ? (p.day ? "day" : "night") : "";
  const count = names.length,
    active = index % count;
  useEffect(() => {
    const mq = matchMedia("(max-width:699px)"),
      update = () => setCompact(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (!p.active) {
      paint(active);
      return;
    }
    let live = true;
    if (p.gate) {
      const first = path("afterNight");
      void decode(first).then((ok) => {
        if (live && ok) show((v) => ({ ...v, afterNight: first }));
      });
      if (window.innerWidth < 700) void decode("/season27/afterNight.webp");
    }
    const load = async (i: number) => {
      const key = item(i);
      if (!key) return true;
      const url = path(key);
      if (!(await decode(url)) || !live) return false;
      show((v) => (v[key] === url ? v : { ...v, [key]: url }));
      return true;
    };
    void load(active).then((ok) => {
      if (!live) return;
      if (ok) {
        paint(active);
      }
      void load((active + 1) % count);
    });
    return () => {
      live = false;
    };
  }, [active, p.active, p.day, p.gate, regional, compact, count]);
  const visible =
    regional &&
    !images[item(painted)] &&
    !images[item(painted).replace(/Day|Night/, p.day ? "Night" : "Day")]
      ? 0
      : painted % count;
  useLayoutEffect(() => {
    if (!regional) return;
    const [bg, fg] = homes[visible][p.day ? "day" : "night"];
    const style = document.documentElement.style;
    style.setProperty("--regional-bg", bg);
    style.setProperty("--regional-accent", fg);
    return () => {
      style.removeProperty("--regional-bg");
      style.removeProperty("--regional-accent");
    };
  }, [regional, p.day, visible]);
  return { names, count, active, p, visible, item, images };
}
export function Gallery({ scenes: s }: { scenes: ReturnType<typeof useScenes> }) {
  return (
    <div aria-hidden="true" className="gallery">
      {s.names.map((name, i) => {
        const key = s.item(i),
          source =
            s.images[key] ||
            s.images[key.replace(/Day|Night/, s.p.day ? "Night" : "Day")] ||
            (!s.p.regional && s.images[s.p.day ? "night" : "day"]);
        return (
          <div
            key={s.p.regional ? homes[i].name : name}
            className={
              "frame " +
              (key ? "winter-home" : ["first", "second", "third"][i]) +
              (s.visible === i ? " active" : "")
            }
            data-place={s.p.regional ? homes[i].name : undefined}
            style={
              key
                ? {
                    backgroundImage: source ? 'url("' + source + '")' : undefined,
                    backgroundPosition: (s.p.regional ? homes[i].focus : 76) + "% center",
                  }
                : undefined
            }
          >
            {s.p.regional && (
              <div className="house-lights">
                {[0, 1, 2, 3, 4].map((k) => (
                  <i key={k} />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
