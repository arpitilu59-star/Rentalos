import {
  useRef,
  useLayoutEffect,
  useState,
  type PointerEvent,
  type MouseEvent,
  type KeyboardEvent,
} from "react";
import "./ros-cards.css";

function quiet() {
  return (
    matchMedia("(prefers-reduced-motion: reduce)").matches ||
    document.documentElement.dataset.motion === "off"
  );
}
export function useCardMotion() {
  const [off, set] = useState(false);
  useLayoutEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const read = () => set(quiet());
    read();
    media.addEventListener("change", read);
    const observer = new MutationObserver(read);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-motion"],
    });
    return () => {
      media.removeEventListener("change", read);
      observer.disconnect();
    };
  }, []);
  return off;
}
export function useSlide(move: (step: number) => void, ms: number) {
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const until = useRef(0),
    suppress = useRef(false);
  function step(n: number) {
    if (!quiet() && performance.now() < until.current) return;
    until.current = performance.now() + ms;
    move(n);
  }
  return {
    step,
    handlers: {
      onKeyDown(e: KeyboardEvent<HTMLElement>) {
        if (
          e.altKey ||
          e.ctrlKey ||
          e.metaKey ||
          e.shiftKey ||
          !["ArrowLeft", "ArrowRight"].includes(e.key)
        )
          return;
        e.preventDefault();
        if (!e.repeat) step(e.key === "ArrowRight" ? 1 : -1);
      },
      onPointerDown(e: PointerEvent<HTMLElement>) {
        suppress.current = false;
        if (!e.isPrimary || e.button !== 0) {
          start.current = null;
          return;
        }
        start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
        (e.target as Element).setPointerCapture?.(e.pointerId);
      },
      onPointerCancel() {
        start.current = null;
      },
      onPointerUp(e: PointerEvent<HTMLElement>) {
        const p = start.current;
        start.current = null;
        if (!p || p.id !== e.pointerId) return;
        const dx = e.clientX - p.x,
          dy = e.clientY - p.y;
        suppress.current = Math.hypot(dx, dy) > 10;
        if (Math.abs(dx) > 38 && Math.abs(dx) > Math.abs(dy) * 1.2) step(dx < 0 ? 1 : -1);
      },
      onClickCapture(e: MouseEvent<HTMLElement>) {
        if (
          (suppress.current || (performance.now() < until.current && !quiet())) &&
          e.detail &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.shiftKey &&
          !e.altKey
        ) {
          e.preventDefault();
          e.stopPropagation();
        }
        suppress.current = false;
      },
      onDragStart(e: MouseEvent<HTMLElement>) {
        e.preventDefault();
      },
    },
  };
}

const key = "ros-card-origin";
type Origin = {
  id: string;
  url: string;
  at: number;
  y: number;
  rect: DOMRect;
  filters?: unknown;
  opened?: boolean;
};
function read(): Origin | undefined {
  try {
    const info = JSON.parse(sessionStorage.getItem(key) || "null");
    if (info && Date.now() >= info.at && Date.now() - info.at < 3600000) return info;
  } catch {
    /* Storage may be disabled. */
  }
}
function write(info: Origin) {
  try {
    sessionStorage.setItem(key, JSON.stringify(info));
  } catch {
    /* native navigation still works */
  }
}
export function remember(e: MouseEvent<HTMLAnchorElement>, id: string, filters: unknown) {
  if (e.button || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  write({
    id,
    url: location.href,
    at: Date.now(),
    y: scrollY,
    rect: e.currentTarget.getBoundingClientRect(),
    filters,
  });
}
export function returning() {
  const info = read();
  if (info?.opened && info.url === location.href) return info;
}
export function useRestoreRoom(list: string) {
  const anchor = useRef<HTMLDivElement>(null);
  const [selected, select] = useState("");
  useLayoutEffect(() => {
    function restore() {
      const info = returning();
      if (!info || !list.split(",").includes(info.id)) return;
      select(info.id);
      sessionStorage.removeItem(key);
      requestAnimationFrame(() => {
        const a = anchor.current?.querySelector<HTMLAnchorElement>("[data-r-open]");
        if (!a) return;
        window.scrollTo({ top: info.y, behavior: "instant" });
        a.focus({ preventScroll: true });
        const box = a.getBoundingClientRect();
        if (box.bottom < 70 || box.top > innerHeight)
          a.scrollIntoView({ block: "center", behavior: "instant" });
      });
    }
    restore();
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, [list]);
  return { anchor, selected, select };
}
export function useRoomArrival(id: string, enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null),
    from = useRef(false);
  useLayoutEffect(() => {
    if (!enabled || !ref.current) return;
    const info = read();
    if (!info || info.id !== id || info.opened || Date.now() - info.at > 30000) return;
    from.current = true;
    write({ ...info, opened: true });
    const box = ref.current.getBoundingClientRect(),
      r = info.rect;
    if (quiet() || !box.width || !box.height) return;
    ref.current.animate?.(
      [
        {
          transformOrigin: "0 0",
          transform:
            "translate(" +
            (r.left - box.left) +
            "px," +
            (r.top - box.top) +
            "px) scale(" +
            r.width / box.width +
            "," +
            r.height / box.height +
            ")",
          borderRadius: "26px",
          opacity: 0.7,
        },
        { transformOrigin: "0 0", transform: "none", opacity: 1 },
      ],
      { duration: 550, easing: "cubic-bezier(.22,.72,.15,1)" },
    );
  }, [enabled, id]);
  return { ref, from };
}
