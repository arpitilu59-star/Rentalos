import { useState, type ReactNode, type CSSProperties } from "react";
import { Link } from "@tanstack/react-router";
import { Heart } from "lucide-react";
import { LiveFeedCover } from "@/components/LiveFeedCover";
import { RoomSaveButton } from "@/components/RoomSaveButton";
import { bedSummary, propertyName } from "@/lib/property-types";
import { remember, useCardMotion, useRestoreRoom, useSlide } from "./CardMotion";

import { type Listing, valid, money, title, terms, positions } from "./card-data";
function Compare({ rooms, first, second }: { rooms: Listing[]; first: string; second: string }) {
  const [ids, set] = useState([first, second]);
  const pair = ids.map((id) => rooms.find((r) => r.id === id));
  if (!pair[0] || !pair[1]) return null;
  const left = terms(pair[0]).fields,
    right = terms(pair[1]).fields;
  return (
    <div data-ros="compare" role="region" tabIndex={0} aria-label="Compare rooms">
      <table>
        <thead>
          <tr>
            <th scope="col">Compare rooms</th>
            {ids.map((id, i) => (
              <th scope="col" key={i}>
                <select
                  aria-label={"Room " + (i + 1)}
                  value={id}
                  onChange={(e) => set(ids.map((v, j) => (i === j ? e.target.value : v)))}
                >
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id} disabled={r.id === ids[1 - i]}>
                      {title(r)}
                    </option>
                  ))}
                </select>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(Object.keys(left) as (keyof typeof left)[]).map((k) => (
            <tr key={k}>
              <th scope="row">{k}</th>
              <td>{left[k]}</td>
              <td>{right[k]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
type Props = {
  rooms: Listing[];
  filters?: unknown;
  summary?: (r: Listing) => ReactNode;
  save?: { ids?: string[]; busy: boolean; toggle: (id: string) => void };
};
export function RoomFlow({ rooms, filters, save, summary }: Props) {
  const { anchor, selected, select } = useRestoreRoom(rooms.map((r) => r.id).join(","));
  const [compare, setCompare] = useState(false),
    off = useCardMotion();
  const n = rooms.length,
    index = Math.max(
      0,
      rooms.findIndex((r) => r.id === selected),
    );
  const { step, handlers } = useSlide((d) => {
    if (n < 2) return;
    select(rooms[(index + d + n) % n].id);
    if (anchor.current?.querySelector("[data-r-track]")?.contains(document.activeElement))
      requestAnimationFrame(() =>
        anchor.current?.querySelector<HTMLElement>("[data-r-open]")?.focus({ preventScroll: true }),
      );
  }, 560);
  if (!n) return null;
  return (
    <div
      ref={anchor}
      data-ros="rooms"
      data-ready=""
      data-motion={off ? "off" : "on"}
      role="region"
      aria-label="Rental homes"
      aria-roledescription="carousel"
      data-size={n}
      style={{ "--shift": index === 0 ? "-14%" : "14%" } as CSSProperties}
    >
      <div data-r-track="" {...handlers}>
        {positions(n, index).map((j, i) => {
          const r = rooms[j],
            p = r.properties,
            active = j === index,
            name = title(r);
          const photos =
            Array.isArray(r.myr_photos) && r.myr_photos.length ? r.myr_photos : p?.myr_cover_photos;
          const d = i === 0 ? -1 : 1;
          const chosen = !!save?.ids?.includes(r.id),
            unit = terms(r).unit;
          const city = [p?.locality, p?.myr_city || p?.city].filter(Boolean).join(", ");
          return (
            <article
              key={r.id}
              data-r-item=""
              data-pos={active ? "active" : d < 0 ? "prev" : "next"}
            >
              <div className="ros-cover" aria-hidden="true" inert>
                <LiveFeedCover
                  target={{ kind: "room", id: r.id }}
                  fallback={
                    Array.isArray(photos) && typeof photos[0] === "string" ? photos[0] : null
                  }
                  alt=""
                  decorative
                  posterOnly={!active}
                  priority={active}
                  preloadPreview={active}
                  aspectClass="h-full"
                  expandOnClick={false}
                />
              </div>
              {active ? (
                <>
                  <Link
                    data-r-open=""
                    to="/myr/room/$id"
                    params={{ id: r.id }}
                    onClick={(e) => remember(e, r.id, filters)}
                  >
                    <span data-r-copy="">
                      <span>
                        {[propertyName(p?.property_type), city].filter(Boolean).join(" · ")}
                      </span>
                      <span data-r-title="">{name}</span>
                      {p?.property_type === "pg" && r.capacity != null && (
                        <span>{bedSummary(r.capacity, r.occupied_count ?? 0)}</span>
                      )}
                      <span data-r-row="">
                        <span data-r-money="">
                          <b>{money(r.rent_amount)}</b>{" "}
                          {valid(r.rent_amount) && (
                            <small>
                              {unit ? "/ " + unit + " / month" : "/ month · Check terms"}
                            </small>
                          )}
                        </span>
                        <span data-r-action="">View details ↗</span>
                      </span>
                    </span>
                  </Link>
                  {p?.verification_status === "verified" && (
                    <span data-r-tag="">Property verified</span>
                  )}
                  {save ? (
                    <button
                      type="button"
                      data-r-save=""
                      aria-pressed={chosen}
                      disabled={save.busy}
                      aria-label={(chosen ? "Unsave " : "Save ") + name}
                      onClick={() => save.toggle(r.id)}
                    >
                      <Heart size={21} fill={chosen ? "currentColor" : "none"} />
                    </button>
                  ) : (
                    <div className="ros-save">
                      <RoomSaveButton roomId={r.id} />
                    </div>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  className="ros-side"
                  aria-label={"Bring " + name + " to the centre"}
                  onClick={() => step(d)}
                />
              )}
            </article>
          );
        })}
      </div>
      {summary?.(rooms[index])}
      {n > 1 && (
        <div data-r-tray="" onKeyDown={handlers.onKeyDown}>
          <button data-r-control="" aria-label="Previous room" onClick={() => step(-1)}>
            ←
          </button>
          <span data-r-status="" aria-live="polite" aria-atomic="true">
            {index + 1} / {n}
            <span className="sr-only"> {title(rooms[index])}</span>
          </span>
          <button data-r-control="" aria-label="Next room" onClick={() => step(1)}>
            →
          </button>
          <button data-r-control="" aria-expanded={compare} onClick={() => setCompare(!compare)}>
            {compare ? "Close comparison" : "Compare rooms"}
          </button>
        </div>
      )}
      {n > 1 && compare && (
        <Compare
          key={rooms.map((r) => r.id).join()}
          rooms={rooms}
          first={rooms[index].id}
          second={rooms[(index + 1) % n].id}
        />
      )}
    </div>
  );
}
