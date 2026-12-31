import { useRef, useLayoutEffect, type ReactNode } from "react";
import { useCardMotion } from "./CardMotion";

/** Measure only when a section, header or viewport changes. Scrolling itself stays native. */
export function FeatureStack({
  enabled,
  summary,
  children,
}: {
  enabled: boolean;
  summary: ReactNode;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const off = useCardMotion();
  useLayoutEffect(() => {
    const stack = root.current;
    if (!stack || !enabled) return;
    const header = stack.closest(".min-h-screen")?.querySelector("header");
    let frame = 0;
    function measure() {
      if (!stack) return;
      const top = (header?.offsetHeight ?? 80) + 10;
      const available = innerHeight - top - 78;
      const cards = Array.from(stack.querySelectorAll<HTMLElement>(":scope > section"));
      const canStick =
        !off && available >= 330 && innerWidth >= 350 && (window.visualViewport?.scale ?? 1) <= 1;
      const sizes = cards.map((card) => {
        const title = card.querySelector<HTMLElement>("h2,h3");
        const row = title?.parentElement === card ? title : title?.parentElement;
        return {
          height: card.offsetHeight,
          head: row
            ? Math.ceil(row.getBoundingClientRect().bottom - card.getBoundingClientRect().top) + 9
            : 0,
          overflow: card.scrollWidth > card.clientWidth + 1,
        };
      });
      let offset = 0,
        bottom = 0;
      stack.style.setProperty("--ros-top", top + "px");
      stack.dataset.sticky = canStick ? "yes" : "no";
      cards.forEach((card, i) => {
        const { height, head, overflow } = sizes[i];
        // A tall answer needs free scrolling. Resume stacking at the next usable section.
        const pinned = canStick && head > 0 && !overflow && height + offset <= available;
        card.dataset.pinned = String(pinned);
        card.style.setProperty("--r-index", String(i + 1));
        card.style.setProperty("--r-offset", offset + "px");
        card.style.setProperty("--r-mask", Math.max(0, bottom - height - offset + 2) + "px");
        bottom = Math.max(bottom, offset + height);
        if (pinned) offset += head;
        else {
          offset = 0;
          bottom = 0;
        }
      });
      const last = sizes.at(-1);
      // Allow the last card to reach its slot before the whole stack scrolls away.
      stack.style.setProperty(
        "--tail",
        canStick && last
          ? Math.max(0, available - (offset - last.head) - last.height + 20) + "px"
          : "0px",
      );
    }
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const ro = new ResizeObserver(schedule);
    const sync = () => {
      ro.disconnect();
      if (header) ro.observe(header);
      for (const card of stack.children) ro.observe(card);
      measure();
    };
    const mo = new MutationObserver(sync);
    mo.observe(stack, { childList: true });
    sync();
    window.addEventListener("resize", schedule);
    window.visualViewport?.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener("resize", schedule);
      window.visualViewport?.removeEventListener("resize", schedule);
    };
  }, [enabled, off]);
  if (!enabled) return <>{children}</>;
  return (
    <div className="room-features">
      <aside className="room-context">{summary}</aside>
      <div ref={root} data-ros="stack">
        {children}
      </div>
    </div>
  );
}
