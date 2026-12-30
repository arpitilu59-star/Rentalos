import {Gallery,useScenes} from "@/season27/Scenes";
import { useEffect, useState, useRef } from "react";
import { PROPERTY_NAMES, PROPERTY_TYPES } from "@/lib/property-types";
export const empty = { where: "", kind: "", rent: "", sort: "" };
export type Search = typeof empty;
export function Header({
  signedIn,
  subpage = false,
  onList,
  savedCount,
  onSaved,
  onlySaved,
}: {
  signedIn: boolean;
  subpage?: boolean;
  onList?: (event: React.MouseEvent<HTMLAnchorElement>) => void;
  savedCount: number;
  onSaved: () => void;
  onlySaved: boolean;
}) {
  const [open, setOpen] = useState(false),
    header = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (!header.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        document.getElementById("menu")?.focus();
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <header ref={header}>
      <div className="wrap nav">
        <a
          aria-label="RentalOS"
          className="logo"
          href={subpage ? "/" : "#top"}
          onClick={() => setOpen(false)}
        >
          <img alt="" height="42" src="/rental-life/r.webp" width="42" />
          <span>entalos</span>
        </a>
        <nav
          aria-label="Main"
          id="navigation"
          className={open ? "open" : ""}
          onClick={() => setOpen(false)}
        >
          <a href={subpage ? "/myr/browse" : "#homes"}>Rooms &amp; PGs</a>
          <a href={subpage ? "/myr/roommates" : "#roommates"}>Roommates</a>
          <a href="/for-landlords">For landlords</a>
          <a href={subpage ? "/how-it-works" : "#how-it-works"}>How it works</a>
          <a href={subpage ? "/pricing" : "#pricing"}>Pricing</a>
          <a href={subpage ? "/#android-apps" : "#android-apps"}>Apps</a>
          <a className="onlyMobile" href={signedIn ? "/tenant/login" : "/login"}>
            {signedIn ? "Tenant portal" : "Log in"}
          </a>
          <a className="onlyMobile" href="/landlord/login" onClick={onList}>
            {signedIn ? "Dashboard" : "List a property"}
          </a>
        </nav>
        <div className="actions">
          <button
            aria-label="Saved homes"
            className={savedCount ? "bookmarks on" : "bookmarks"}
            onClick={() => {
              setOpen(false);
              onSaved();
            }}
            aria-pressed={onlySaved}
            id="saved"
            title="Saved homes"
          >
            <svg>
              <use href="#heart"></use>
            </svg>
            <span hidden={!savedCount} id="count">
              {savedCount}
            </span>
          </button>
          <a className="login" href={signedIn ? "/tenant/login" : "/login"}>
            {signedIn ? "Tenant portal" : "Log in"}
          </a>
          <a className="cta list" href="/landlord/login" onClick={onList}>
            {signedIn ? "Dashboard" : "List a property"}
          </a>
          <button
            aria-controls="navigation"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            aria-label="Menu"
            className="onlyMobile"
            id="menu"
          >
            <svg>
              <use href={open ? "#close" : "#bars"}></use>
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
}
export function SearchFields({
  value,
  onChange,
  options,
  modal = false,
}: {
  value: Search;
  onChange: (v: Search) => void;
  options: string[];
  modal?: boolean;
}) {
  const input = (key: keyof Search) => ({
    value: value[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      onChange({ ...value, [key]: e.target.value }),
  });
  return (
    <>
      <label className={modal ? "" : "location"}>
        {!modal && (
          <svg>
            <use href="#pin" />
          </svg>
        )}
        <span>Location</span>
        <input
          aria-label="City or locality"
          autoComplete="off"
          list="areas"
          placeholder="City or locality"
          type="search"
          {...input("where")}
        />
        {!modal && (
          <datalist id="areas">
            {options.map((o) => (
              <option key={o} value={o} />
            ))}
          </datalist>
        )}
      </label>
      <label className={modal ? "pick" : ""}>
        {!modal && (
          <svg>
            <use href="#house" />
          </svg>
        )}
        <span>Property type</span>
        <select aria-label="Property type" {...input("kind")}>
          <option value="">All types</option>
          {PROPERTY_TYPES.map((k) => (
            <option key={k} value={k}>
              {k === "pg" ? "Shared PG" : k === "room" ? "Private room" : PROPERTY_NAMES[k]}
            </option>
          ))}
        </select>
        <svg className="down">
          <use href="#chev" />
        </svg>
      </label>
      <label className={modal ? "pick" : ""}>
        {!modal && <b className="rupee">₹</b>}
        <span>Monthly rent</span>
        <select aria-label="Maximum monthly rent" {...input("rent")}>
          <option value="">Any budget</option>
          {[6000, 10000, 15000, 20000, 30000, 50000].map((n) => (
            <option key={n} value={n}>
              Up to ₹{n.toLocaleString("en-IN")}
            </option>
          ))}
        </select>
        <svg className="down">
          <use href="#chev" />
        </svg>
      </label>
      {modal && (
        <label className="pick">
          Sort by
          <select {...input("sort")}>
            <option value="">Recommended</option>
            <option value="low">Lowest rent</option>
            <option value="high">Highest rent</option>
          </select>
          <svg>
            <use href="#chev" />
          </svg>
        </label>
      )}
    </>
  );
}
export function Hero({
  draft,
  setDraft,
  search,
  options,
  location,
  modal,
}: {
  draft: Search;
  setDraft: (v: Search) => void;
  search: (v: Search) => void;
  options: string[];
  location: string;
  modal: boolean;
}) {
  const [slide, change] = useState(0),
    [playing, play] = useState(true),
    [editing, setEditing] = useState(false);
  const root = useRef<HTMLElement>(null);
  const scenes=useScenes(slide);
  const {count,p}=scenes;
  useEffect(()=>{if(p.regional)change(0)},[p.regional]);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const stop = () => {
      if (mq.matches) play(false);
    };
    stop();
    mq.addEventListener("change", stop);
    return () => mq.removeEventListener("change", stop);
  }, []);
  useEffect(() => {
    if (!playing || editing || modal || p.gate) return;
    const timer = window.setInterval(() => {
      if (
        !document.hidden &&
        (root.current?.getBoundingClientRect().bottom ?? 0) > 70 &&
        !document.querySelector("dialog[open],.ros-stage,.ros-welcome,[aria-modal=true],input:focus,textarea:focus,select:focus")
      )
        change((s) => (s + 1) % count);
    }, p.active ? 9000 : 3600);
    return () => clearInterval(timer);
  }, [playing, editing, modal,count,p.gate,p.active]);
  return (
    <section aria-labelledby="title" className="hero" ref={root}>
      <Gallery scenes={scenes}/>
      {p.winter && <div aria-hidden="true" className="ros-chimes">
        <i>✧</i><i>❄︎</i><i>✦</i><i>❄︎</i><i>✧</i>
      </div>}
      <div className="wrap cover">
        <div className="eyebrow appear">
          <svg>
            <use href="#pin"></use>
          </svg>
          {location || "Jaipur, Rajasthan"}
        </div>
        <h1 id="title">
          <span>The smarter way to</span>{" "}
          <span>
            rent, manage{" "}
            <em>
              and live.
              <svg aria-hidden="true" viewBox="0 0 255 20">
                <path d="M3 17Q112 -4 251 10" pathLength="1"></path>
              </svg>
            </em>
          </span>
        </h1>
        <p className="lead appear">
          Find a room, meet a roommate or manage your property.
          <br className="wide" /> Track rent, bills and repairs in one place.
        </p>
        <form
          id="find"
          role="search"
          onFocus={() => setEditing(true)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setEditing(false);
          }}
          onSubmit={(e) => {
            e.preventDefault();
            search(draft);
          }}
        >
          <SearchFields options={options} value={draft} onChange={setDraft} />
          <button className="cta" type="submit">
            <svg>
              <use href="#search" />
            </svg>
            Search
          </button>
        </form>
        <div className="herolinks">
          <a href="/for-landlords#demo">Try Demo Without Registration</a>
          <a href="#roommates">Find a roommate</a>
        </div>
        <div aria-label={p.regional?"Regional home illustrations":"Interior gallery"} className="slides" role="group">
          {scenes.names.map((name, i) => (
            <button
              key={name}
              aria-label={name}
              data-slide={i}
              aria-pressed={scenes.active === i}
              onClick={() => {
                change(i);
                play(false);
              }}
            />
          ))}
          <button
            id="toggle"
            aria-label={playing ? "Pause gallery" : "Play gallery"}
            onClick={() => play(!playing)}
          >
            <svg>
              <use href={playing ? "#pause" : "#play"} />
            </svg>
          </button>
        </div>
      </div>
    </section>
  );
}
