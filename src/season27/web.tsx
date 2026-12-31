import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import { useRouterState } from "@tanstack/react-router";
import { clock, period, nextWake, DECORATE, DAY_START, DAY_END } from "./clock";
import { START, GATE, LAUNCH, phase, webMoment } from "./timeline";
import { useFilmSound } from "./sound";
import { Weather } from "./weather";
import scissors from "./scissors.svg?raw";
import "./winter.css";
import "./workspace.css";

// Installed before body parsing. Independent timeout also lifts the opaque fallback when hydration fails.
export const firstPaint = DECORATE
  ? `(()=>{if(location.pathname!=='/')return;
const root=document.documentElement,start=${GATE},end=${LAUNCH},now=Date.now();
if(now>=${START}){const hour=new Date(now+19800000).getUTCHours();root.dataset.rosPalette=hour>=${DAY_START}&&hour<${DAY_END}?"day":"night"}
if(now>=end)root.dataset.rosHomes="on";
if(now>=start&&now<end){root.setAttribute("data-veil","");setTimeout(()=>root.removeAttribute("data-veil"),end-now)}})()`
  : "";
const initial = period(NaN),
  Context = createContext(initial);
export const usePeriod = () => useContext(Context);
const isPublic = (path: string) =>
  /^\/(?:|about|pricing|contact|how-it-works|for-landlords|rooms-in\/[^/]+|myr\/(?:browse|roommates|(?:room|listing)\/[^/]+)|privacy|terms|rental-policy|survey|review|reviews)\/?$/.test(
    path,
  );
export function Season({ children }: { children: ReactNode }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const ownerArea = useRouterState({
    select: (s) => s.matches.some((m) => m.routeId === "/_authenticated"),
  });
  const visible = isPublic(path);
  const dashboard =
    !visible &&
    (ownerArea || /^\/(tenant|myr)(?:\/|$)/.test(path)) &&
    !/(?:^|\/)(?:login|onboard|onboarding|verify-identity|payment|payments|roommate-chat|messages|checkout|admin)(?:\/|$)/.test(
      path,
    );
  const [p, set] = useState(initial);
  const [theme, setTheme] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (!dashboard) return;
    const read = () => {
      try {
        setTheme(window.localStorage.getItem("theme"));
      } catch {
        setTheme(null);
      }
    };
    read();
    window.addEventListener("rentalos-theme", read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener("rentalos-theme", read);
      window.removeEventListener("storage", read);
    };
  }, [dashboard]);
  const night = theme === "dark" || (theme !== "light" && !p.day);
  useLayoutEffect(() => {
    const html = document.documentElement;
    if (!visible && !dashboard) {
      html.removeAttribute("data-veil");
      return;
    }
    let live = true,
      id: number,
      refresh = 0;
    const update = () => {
      if (!live) return;
      const now = clock.now(),
        next = period(now);
      if (!next.active) delete html.dataset.rosPalette;
      if (!next.gate || path !== "/") html.removeAttribute("data-veil");
      if (!next.regional) delete html.dataset.rosHomes;
      set((old) =>
        Object.keys(next).some(
          (key) => old[key as keyof typeof next] !== next[key as keyof typeof next],
        )
          ? next
          : old,
      );
      clearTimeout(id);
      id = window.setTimeout(wake, Math.min(nextWake(now), next.winter ? 60000 : 3600000));
    };
    function wake() {
      update();
      if (!document.hidden && (performance.now() - refresh > 240000 || !refresh)) {
        refresh = performance.now() || 1;
        void clock.sync("/api/ready").then(update);
      }
    }
    const resume = () => {
      if (!document.hidden) {
        refresh = 0;
        wake();
      }
    };
    wake();
    window.addEventListener("pageshow", resume);
    window.addEventListener("focus", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      live = false;
      clearTimeout(id);
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("focus", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [visible, dashboard, path]);
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (dashboard && p.regional) {
      root.dataset.rosWorkspace = night ? "night" : "day";
      return () => {
        delete root.dataset.rosWorkspace;
      };
    }
    if (!visible || !p.active) return;
    root.dataset.rosPalette = p.day ? "day" : "night";
    if (p.winter && !p.regional) root.dataset.rosWinter = "on";
    if (p.regional) root.dataset.rosHomes = "on";
    return () => {
      delete root.dataset.rosPalette;
      delete root.dataset.rosWinter;
      delete root.dataset.rosHomes;
    };
  }, [visible, dashboard, p, night]);
  return (
    <Context.Provider value={p}>
      {children}
      {dashboard &&
        p.winter &&
        createPortal(
          <Weather night={night} moment={null} interactive={p.regional} quiet />,
          document.body,
        )}
      {visible && p.winter && <Atmosphere landing={path === "/"} />}
    </Context.Provider>
  );
}
type Moment = { kind: "welcome" | "live"; start: number };
function Atmosphere({ landing }: { landing: boolean }) {
  const p = usePeriod(),
    played = useRef(false),
    watch = useRef(false);
  const [moment, show] = useState<Moment | null>(null);
  useLayoutEffect(() => {
    if (!landing) {
      played.current = false;
      watch.current = false;
      show(null);
      return;
    }
    const check = () => {
      if (document.hidden) {
        watch.current = false;
        show(null);
        return;
      }
      const now = clock.now();
      if (p.gate && now < LAUNCH) {
        watch.current = true;
        return;
      }
      if (!p.greeting) {
        show(null);
        return;
      }
      const kind = webMoment(now, watch.current, played.current);
      if (kind === "none") return;
      played.current = true;
      show({ kind, start: kind === "live" ? LAUNCH : now });
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [p.greeting, p.gate, landing]);
  useEffect(() => {
    if (!moment) return;
    const stop = () => show(null);
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && moment.kind === "welcome") stop();
    };
    const id = setTimeout(
      stop,
      Math.max(0, moment.start + (moment.kind === "live" ? 6250 : 2800) - clock.now()),
    );
    document.addEventListener("keydown", esc);
    return () => {
      clearTimeout(id);
      document.removeEventListener("keydown", esc);
    };
  }, [moment]);
  const live = moment?.kind === "live";
  // The modal unmounts one render before the live stage is created. Keep its
  // audio element running across that handoff so the cut is heard only once.
  const continuing = p.greeting && watch.current && !played.current;
  const sound = useFilmSound(landing && (p.gate || continuing), landing ? moment : null);
  return createPortal(
    <>
      {landing &&
        (p.gate ? (
          <Gate sound={sound} />
        ) : live ? (
          <>
            <Stage start={moment.start} />
            {sound}
          </>
        ) : !p.regional ? (
          <Timer ornament />
        ) : null)}
      {landing && moment?.kind === "welcome" && (
        <div className="ros-welcome">
          <div>
            <button type="button" aria-label="Close New Year greeting" onClick={() => show(null)}>
              ×
            </button>
            {sound}
            <Wish />
          </div>
        </div>
      )}
      <Weather
        night={!p.day}
        moment={landing ? moment : null}
        interactive={p.regional && !moment}
      />
    </>,
    document.body,
  );
}
function Timer({ ornament = false }) {
  const [now, set] = useState(clock.now);
  useEffect(() => {
    let id: number;
    const update = () => {
      clearTimeout(id);
      const t = clock.now();
      set(t);
      if (!document.hidden && t < LAUNCH)
        id = window.setTimeout(update, ((LAUNCH - t - 1) % 1000) + 1);
    };
    update();
    window.addEventListener("pageshow", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearTimeout(id);
      window.removeEventListener("pageshow", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  const w = phase(now).web;
  if (ornament && !w.ornamentClock) return null;
  return (
    <div
      role="timer"
      aria-live="off"
      aria-label="Time until New Year in India"
      className={ornament ? "ros-bomb" : "ros-time"}
    >
      <div>
        <strong>{ornament ? w.ornamentClock : (w.curtainClock ?? "00:00")}</strong>
        <small>{ornament ? "DAYS   HRS   MIN   SEC" : "MINUTES      SECONDS"}</small>
      </div>
    </div>
  );
}
function Gate({ sound }: { sound: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current!,
      html = document.documentElement,
      body = document.body;
    const focus = document.activeElement,
      x = scrollX,
      y = scrollY;
    const restore = [html, body].map(
      (el) => [el, el.style.overflow, el.style.overscrollBehavior] as const,
    );
    const block = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key === "Tab") {
        e.preventDefault();
        node.querySelector("button")?.focus({ preventScroll: true });
        e.stopImmediatePropagation();
        return;
      }
      if (
        e instanceof KeyboardEvent &&
        (e.key === " " || e.key === "Enter") &&
        e.target instanceof HTMLButtonElement &&
        node.contains(e.target)
      )
        return;
      if (e instanceof KeyboardEvent && (e.altKey || e.ctrlKey || e.metaKey)) return;
      if (
        !(e instanceof KeyboardEvent) ||
        [
          "Tab",
          " ",
          "Escape",
          "PageUp",
          "PageDown",
          "Home",
          "End",
          "ArrowUp",
          "ArrowDown",
        ].includes(e.key)
      )
        e.preventDefault();
      e.stopImmediatePropagation();
    };
    let done = false;
    const top = () => {
      if (!done && clock.now() < LAUNCH && !node.open) node.showModal();
    };
    top();
    html.removeAttribute("data-veil");
    for (const [el] of restore) {
      el.style.overflow = "hidden";
      el.style.overscrollBehavior = "none";
    }
    const events = ["wheel", "touchmove", "keydown", "cancel"];
    for (const ev of events)
      document.addEventListener(ev, block, { capture: true, passive: false });
    const obs = new MutationObserver((records) => {
      if (
        !done &&
        records.some(
          (r) => r.target !== node && r.target instanceof HTMLDialogElement && r.target.open,
        )
      ) {
        node.close();
        top();
      }
    });
    obs.observe(body, { subtree: true, attributes: true, attributeFilter: ["open"] });
    const release = () => {
      if (done) return;
      done = true;
      obs.disconnect();
      for (const ev of events) document.removeEventListener(ev, block, true);
      node.close();
      for (const [el, o, b] of restore) {
        el.style.overflow = o;
        el.style.overscrollBehavior = b;
      }
      if (focus instanceof HTMLElement && focus.isConnected) focus.focus({ preventScroll: true });
      if (location.pathname === "/") window.scrollTo({ left: x, top: y, behavior: "instant" });
    };
    let id: ReturnType<typeof setTimeout>;
    const expire = () => {
      // React removes the dialog in the same commit as the reveal. Leave the
      // independent watchdog one second of grace so it cannot expose a frame
      // of the old homepage if rendering is queued behind the timer.
      const remaining = LAUNCH + 1000 - clock.now();
      if (remaining > 0 && !done) id = setTimeout(expire, remaining);
      else release();
    };
    expire();
    const view = window.visualViewport;
    const size = () => node.style.setProperty("--viewport", (view?.height ?? innerHeight) + "px");
    size();
    view?.addEventListener("resize", size);
    return () => {
      clearTimeout(id);
      view?.removeEventListener("resize", size);
      release();
    };
  }, []);
  return (
    <dialog
      aria-label="RentalOS midnight countdown"
      ref={dialog}
      className="ros-gate"
      onCancel={(e) => e.preventDefault()}
    >
      <Stage />
      {sound}
    </dialog>
  );
}
function Wish() {
  return (
    <div className="ros-wish">
      Happy New Year<strong>2027</strong>
    </div>
  );
}
function Stage({ start }: { start?: number }) {
  const [delay] = useState(() => (start ?? LAUNCH) - clock.now());
  return (
    <div
      className={"ros-stage" + (start ? " reveal27" : "")}
      style={{ "--delay": delay + "ms" } as CSSProperties}
    >
      {start && (
        <>
          <Wish />
          <img alt="" className="ros-emblem" src="/season27/roof.webp" />
        </>
      )}
      <div className="ros-drape left" />
      <div className="ros-drape right" />
      <div className="ros-flash" />
      <div className="ros-seal">
        <div className="ros-starlight" aria-hidden="true">
          {Array.from({ length: 15 }, (_, i) => (
            <i
              key={i}
              style={{
                left: 3 + ((i * 43) % 93) + "%",
                top: 3 + ((i * 29) % 86) + "%",
                animationDelay: -i * 0.47 + "s",
                fontSize: 11 + (i % 4) * 5,
              }}
            >
              ✦
            </i>
          ))}
        </div>
        <div className="ros-kicker">THE REVEAL BEGINS IN</div>
        <Timer />
        <div className="ros-brand">
          <img alt="" src="/season27/roof.webp" />
          RentalOS
        </div>
        <small>01 JANUARY 2027&#x3000;✦&#x3000;MIDNIGHT IST</small>
      </div>
      <div className="ros-band">
        {[0, 1].map((side) => (
          <i key={side} className="ros-satin">
            <svg aria-hidden="true" viewBox="0 0 600 50" preserveAspectRatio="none">
              <defs>
                <linearGradient id={"ruby" + side} x1="0%" y1="0%" x2="0%" y2="100%">
                  {[
                    "#ffbe98",
                    "#e22637",
                    "#fa4051",
                    "#c8001d",
                    "#99001a",
                    "#d51128",
                    "#ff9d7d",
                  ].map((color, i) => (
                    <stop
                      key={i}
                      stopColor={color}
                      offset={[0, 0.054, 0.18, 0.48, 0.8, 0.954, 1][i]}
                    />
                  ))}
                </linearGradient>
              </defs>
              <path
                fill={"url(#ruby" + side + ")"}
                d="M0 0 C200 0 400 0 600 0 L600 50 C400 50 200 50 0 50Z"
              />
            </svg>
          </i>
        ))}
        <div className="ros-rays" aria-hidden="true" />
        <img className="ros-bow" src="/season27/bow.webp" alt="" />
        <div className="ros-spark" aria-hidden="true" />
        <div
          className="ros-snips"
          aria-hidden="true"
          dangerouslySetInnerHTML={{ __html: scissors }}
        />
      </div>
    </div>
  );
}
