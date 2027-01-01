import { useEffect, useRef } from "react";
import { useCardMotion } from "./CardMotion";

const base = "/rental-life/journey/";
const labels = ["Discover", "Connect", "Book", "Live", "Pay", "Maintain", "Manage", "Move"];

type Stage = readonly [title: string, body: string, action: string, href: string];
type JourneyApi = { destroy: () => void };

declare global {
  interface Window {
    RentalOSJourney?: { mount: (root: HTMLElement) => JourneyApi | undefined };
  }
}

export function RentalJourney({ stages }: { stages: readonly Stage[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const off = useCardMotion();

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    let instance: JourneyApi | undefined;
    const start = () => {
      instance ??= window.RentalOSJourney?.mount(root);
    };
    // The classic script can finish before hydration or after route navigation.
    document.addEventListener("rentalos-journey-ready", start);
    start();
    return () => {
      document.removeEventListener("rentalos-journey-ready", start);
      instance?.destroy();
    };
  }, []);

  return (
    <div
      ref={ref}
      data-ros-journey=""
      data-asset-base={base}
      data-step-mode="route"
      data-motion={off ? "off" : undefined}
    >
      <link rel="stylesheet" href={base + "journey.css"} precedence="journey" />
      <script async data-manual="" src={base + "journey.js"} />
      <div className="rj-scroll">
        <div className="rj-nav">
          <div className="rj-tabs" aria-label="Rental stages">
            {labels.map((label) => (
              <button type="button" className="rj-tab" key={label}>
                <img
                  src={base + "icons/" + label.toLowerCase() + ".svg"}
                  width={48}
                  height={48}
                  alt=""
                />
                <span>{label}</span>
              </button>
            ))}
          </div>
          <canvas className="rj-route" aria-hidden="true" />
        </div>
      </div>
      <div className="rj-card">
        <div className="rj-copy" aria-live="polite" aria-atomic="true">
          {stages.map(([title, body, action, href], i) => (
            <div key={labels[i]} className="rj-panel">
              <div className="rj-step" aria-hidden="true">
                STEP 0{i + 1} / 08
              </div>
              <h3>{title}</h3>
              <p>{body}</p>
              <a className="rj-action" href={href}>
                {action}
                <span aria-hidden="true">→</span>
              </a>
            </div>
          ))}
        </div>
        <div className="rj-visual" aria-hidden="true">
          <img
            className="rj-poster"
            src={base + "frames/discover.webp"}
            alt=""
            width={648}
            height={504}
          />
          <canvas className="rj-scene" />
        </div>
      </div>
    </div>
  );
}
