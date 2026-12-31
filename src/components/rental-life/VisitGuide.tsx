import { useState } from "react";
import { ArrowRight, Check, Plus } from "lucide-react";
import { usePeriod } from "@/season27/web";
import "./visit-guide.css";

const scenes = [
  {
    room: "Bedroom",
    photo: "sleep",
    alt: "Sunlit bedroom with a bench and framed artwork",
    checks: [
      {
        title: "Furniture",
        x: 53,
        y: 69,
        tip: "Is the mattress included? Ask which pieces stay and photograph their condition before you move in.",
      },
      {
        title: "Daylight",
        x: 86,
        y: 30,
        tip: "Open the curtains and windows. Check ventilation, privacy and how much street noise comes in.",
      },
      {
        title: "Power",
        x: 21,
        y: 50,
        tip: "Try the sockets near the bed with your charger. Ask about power backup and the rate per unit.",
      },
    ],
  },
  {
    room: "Kitchen",
    photo: "kitchen",
    alt: "Bright kitchen with a breakfast counter",
    checks: [
      {
        title: "Cooking",
        x: 41,
        y: 57,
        tip: "Can you cook every day? Ask whether gas or induction is provided and who pays for it.",
      },
      {
        title: "Storage",
        x: 25,
        y: 29,
        tip: "Open the cupboards and check for damp patches. Find out how much shelf space is yours.",
      },
      {
        title: "Water",
        x: 62,
        y: 54,
        tip: "Run the tap, check for leaks and ask when water is available. Is drinking water included?",
      },
    ],
  },
  {
    room: "Shared space",
    photo: "lounge",
    alt: "Shared living room with a blue sofa and tall windows",
    checks: [
      {
        title: "House rules",
        x: 22,
        y: 69,
        tip: "Ask about guests, quiet hours and shared chores. Compare the answers with your routine.",
      },
      {
        title: "Wi-Fi",
        x: 83,
        y: 46,
        tip: "Test the signal where you’ll work and confirm how many people share the connection.",
      },
      {
        title: "Cleaning",
        x: 53,
        y: 79,
        tip: "Check who cleans common areas and whether the charge is per room or per person.",
      },
    ],
  },
];

export function VisitGuide() {
  const { regional } = usePeriod();
  const [index, change] = useState(0);
  const [point, select] = useState(0);
  const scene = scenes[index];
  const active = scene.checks[point];
  if (!regional) return null;
  return (
    <section className="wrap visit-guide" aria-labelledby="guide-heading" id="visit-guide">
      <div className="visit-copy">
        <div className="label">The room visit guide</div>
        <h2 id="guide-heading">
          Look a little <em>closer.</em>
        </h2>
        <p>Choose a space, then tap the markers to see what to check before you rent.</p>
        <div className="visit-tabs" role="group" aria-label="Choose a space">
          {scenes.map(({ room }, i) => (
            <button
              type="button"
              key={room}
              aria-pressed={index === i}
              onClick={() => {
                if (index !== i) {
                  change(i);
                  select(0);
                }
              }}
            >
              {room}
            </button>
          ))}
        </div>
      </div>
      <div className="visit-frame">
        <img
          key={scene.photo}
          width="920"
          height="614"
          loading="lazy"
          decoding="async"
          src={"/rental-life/guide-" + scene.photo + ".webp"}
          alt={scene.alt}
        />
        <small>Example photo</small>
        {scene.checks.map(({ title, x, y }, i) => (
          <button
            type="button"
            className="visit-spot"
            aria-pressed={point === i}
            aria-label={title}
            aria-controls="guide-tip"
            key={title}
            onClick={() => select(i)}
            style={{ left: x + "%", top: y + "%" }}
          >
            <span>{point === i ? <Check size={18} /> : <Plus size={18} />}</span>
            {point === i && <b>{title}</b>}
          </button>
        ))}
      </div>
      <div className="visit-notes">
        <div id="guide-tip" aria-live="polite" aria-atomic="true">
          <strong>{active.title}</strong>
          <p key={active.title}>{active.tip}</p>
        </div>
        <button
          type="button"
          className="visit-next"
          onClick={() => {
            if (point === 2) change((index + 1) % scenes.length);
            select((point + 1) % 3);
          }}
        >
          <span>0{index * 3 + point + 1} / 09</span>
          {point === 2 ? (index === 2 ? "Start again" : "Next space") : "Next check"}
          <ArrowRight size={18} />
        </button>
      </div>
    </section>
  );
}
