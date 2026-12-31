import { useRef, useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { getPostcard } from "@/lib/city-listing.functions";
import { useSlide, useCardMotion } from "./CardMotion";

export function Postcard({
  slug,
  city,
  src,
  alt,
}: {
  slug: string;
  city: string;
  src: string;
  alt: string;
}) {
  const [show, set] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const info = useQuery({
    queryKey: ["public-postcard", slug],
    enabled: show,
    queryFn: () => getPostcard({ data: { slug } }),
    staleTime: 30000,
    retry: 1,
  });
  const count = info.data?.count;
  return (
    <div
      className="ros-post"
      onKeyDown={(e) => {
        if (e.key === "Escape" && show) {
          set(false);
          button.current?.focus();
        }
      }}
    >
      <button
        data-r-item=""
        ref={button}
        type="button"
        aria-label={(show ? "Show photo of " : "Flip postcard for ") + city}
        aria-pressed={show}
        onClick={() => set(!show)}
      >
        <span data-r-face="front" aria-hidden={show}>
          <span data-r-photo="">
            <img alt={alt} loading="lazy" decoding="async" src={src} />
          </span>
          <span data-r-name="">
            {city} <span aria-hidden="true">↻</span>
          </span>
        </span>
        <span data-r-face="back" aria-hidden={!show}>
          <span data-r-name="">{city}</span>
          <span aria-live="polite">
            {info.isPending
              ? "Checking listings…"
              : count == null
                ? "Count unavailable"
                : count + (count === 1 ? " listing" : " listings")}
          </span>
          <small>
            {count === 0
              ? "No live rooms"
              : count == null
                ? ""
                : info.data?.areas?.join(" · ") || "Area breakdown unavailable"}
          </small>
        </span>
      </button>
      {show && <a href={"/rooms-in/" + slug}>Browse {city} →</a>}
    </div>
  );
}

type Review = { display_name: string; body: string; stars: number; consented_at: string };
export function ReviewDeck({ rows }: { rows: Review[] }) {
  const [current, set] = useState(0),
    [direction, fly] = useState(0);
  const off = useCardMotion();
  const index = current % rows.length;
  const { step, handlers } = useSlide((d) => {
    if (rows.length < 2) return;
    if (off) set((index + d + rows.length) % rows.length);
    else fly(d);
  }, 510);
  useEffect(() => {
    if (!direction) return;
    const advance = () => {
      set((index + direction + rows.length) % rows.length);
      fly(0);
    };
    if (off) {
      advance();
      return;
    }
    const timer = setTimeout(advance, 510);
    return () => clearTimeout(timer);
  }, [direction, index, rows.length, off]);
  function quote(i: number) {
    const r = rows[i];
    return (
      <>
        <span aria-label={r.stars + " out of 5 stars"}>{"★".repeat(r.stars)}</span>
        <blockquote>“{r.body}”</blockquote>
        <figcaption>
          {r.display_name} ·{" "}
          <time dateTime={r.consented_at}>
            {new Date(r.consented_at).toLocaleDateString("en-IN", {
              timeZone: "Asia/Kolkata",
              day: "numeric",
              month: "short",
              year: "numeric",
            })}
          </time>
        </figcaption>
      </>
    );
  }
  return (
    <div
      data-ros="review"
      data-ready=""
      data-motion={off ? "off" : "on"}
      id="review-rail"
      role="region"
      aria-label="RentalOS reviews"
      tabIndex={0}
      {...handlers}
    >
      <div data-r-track="" data-fly={direction}>
        <figure data-r-item="" data-pos="prev" aria-hidden="true" />
        <figure data-r-item="" data-pos="next" aria-hidden="true">
          {direction !== 0 && quote((index + direction + rows.length) % rows.length)}
        </figure>
        <figure data-r-item="" data-pos="active" aria-live="polite">
          {quote(index)}
        </figure>
      </div>
      {rows.length > 1 && (
        <div data-r-tray="">
          <button data-r-control="" aria-label="Previous review" onClick={() => step(-1)}>
            ←
          </button>
          <span data-r-status="">
            {index + 1} / {rows.length}
          </span>
          <button data-r-control="" aria-label="Next review" onClick={() => step(1)}>
            →
          </button>
        </div>
      )}
    </div>
  );
}
