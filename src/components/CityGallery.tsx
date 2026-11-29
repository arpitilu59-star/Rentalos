import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, ChevronDown } from "lucide-react";
import { KNOWN_CITIES, slugifyCity } from "@/lib/cities";
import { getAvailableRentalCities } from "@/lib/city-listing.functions";
import photos from "@/lib/city-photos.json";

const featured = KNOWN_CITIES.slice(0, 10);
const byCity = new Map(photos.map((photo) => [photo.city, photo]));

export function CityGallery() {
  const [expanded, setExpanded] = useState(false);
  const [edges, setEdges] = useState({ start: true, end: false });
  const track = useRef<HTMLUListElement>(null);
  const { data: available } = useQuery({
    queryKey: ["public-rental-cities"],
    queryFn: () => getAvailableRentalCities(),
    staleTime: 5 * 60_000,
    retry: 1,
  });
  useEffect(() => {
    const el = track.current;
    if (!el || expanded) return;
    const update = () => {
      const start = el.scrollLeft <= 2;
      const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
      setEdges((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    el.addEventListener("scroll", update, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, [expanded]);
  function scroll(direction: number) {
    const el = track.current;
    if (!el) return;
    const tile = el.firstElementChild;
    const stride = (tile?.getBoundingClientRect().width ?? 240) + 16;
    el.scrollBy({
      left: direction * stride * Math.max(1, Math.floor(el.clientWidth / stride)),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
  return (
    <section
      aria-labelledby="explore-city-heading"
      className="mx-auto max-w-6xl px-4 py-10 md:py-14"
    >
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <h2 id="explore-city-heading" className="text-3xl font-semibold tracking-tight md:text-4xl">
          Explore cities
        </h2>
        <div className="flex items-center gap-2">
          {!expanded && (
            <>
              <button
                type="button"
                aria-label="Previous cities"
                disabled={edges.start}
                onClick={() => scroll(-1)}
                className="grid size-11 place-items-center rounded-full border border-border hover:bg-accent disabled:opacity-35"
              >
                <ArrowLeft size={18} />
              </button>
              <button
                type="button"
                aria-label="Next cities"
                disabled={edges.end}
                onClick={() => scroll(1)}
                className="grid size-11 place-items-center rounded-full border border-border hover:bg-accent disabled:opacity-35"
              >
                <ArrowRight size={18} />
              </button>
            </>
          )}
          <button
            type="button"
            aria-controls="city-gallery"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
            className="ml-1 inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground"
          >
            {expanded ? "Show fewer" : "See more"}
            <ChevronDown size={16} className={expanded ? "rotate-180" : ""} />
          </button>
        </div>
      </div>
      <ul
        key={expanded ? "all" : "featured"}
        id="city-gallery"
        ref={track}
        aria-label={expanded ? "All rental cities" : "Featured rental cities"}
        className={
          expanded
            ? "grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4"
            : "flex snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain px-0.5 pb-4 pt-0.5"
        }
      >
        {(expanded ? KNOWN_CITIES : featured).map((city) => {
          const slug = slugifyCity(city);
          const photo = byCity.get(city);
          return (
            <li
              key={city}
              className={expanded ? "min-w-0" : "w-[62%] shrink-0 snap-start sm:w-[36%] lg:w-[24%]"}
            >
              <Link
                to="/rooms-in/$city"
                params={{ city: slug }}
                className="group block overflow-hidden rounded-2xl border border-border bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <div className="relative aspect-[4/3] overflow-hidden bg-muted">
                  {photo && (
                    <img
                      src={`/cities/${slug}.webp`}
                      width={600}
                      height={450}
                      loading="lazy"
                      decoding="async"
                      alt={photo.landmark}
                      className="size-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-105"
                    />
                  )}
                </div>
                <div className="p-4">
                  <h3 className="text-xl font-semibold leading-tight tracking-tight">{city}</h3>
                  {photo && (
                    <p
                      className="mb-2 mt-1 truncate text-xs text-muted-foreground"
                      title={photo.landmark}
                    >
                      {photo.landmark}
                    </p>
                  )}
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-2.5 py-1 text-xs font-medium text-accent-foreground">
                    {available
                      ? available.includes(slug)
                        ? "Rooms available"
                        : "Upcoming"
                      : "Explore city"}
                  </span>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
      <details className="mt-3 text-xs text-muted-foreground">
        <summary className="w-fit cursor-pointer py-2">Landmark photo credits</summary>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {(expanded ? KNOWN_CITIES : featured).map((city) => {
            const p = byCity.get(city);
            if (!p) return null;
            return (
              <li key={city}>
                <a href={p.source} target="_blank" rel="noreferrer" className="underline">
                  {city} · {p.landmark}
                </a>{" "}
                — {p.artist || "Wikimedia Commons"}.{" "}
                {p.licenseUrl ? (
                  <a href={p.licenseUrl} target="_blank" rel="noreferrer" className="underline">
                    {p.license}
                  </a>
                ) : (
                  p.license
                )}
                .
              </li>
            );
          })}
        </ul>
        <p className="mt-3">Images resized and displayed with a cover crop.</p>
      </details>
    </section>
  );
}
