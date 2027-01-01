import { RoomFlow } from "@/components/rental-life/RoomFlow";
import { returning } from "@/components/rental-life/CardMotion";
import { usePeriod } from "@/season27/web";
import { VisitGuide } from "@/components/rental-life/VisitGuide";
import { OwnerIntro } from "@/components/rental-life/OwnerIntro";
import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { seo, organizationSchema, websiteSchema } from "@/lib/seo";
import { supabase } from "@/integrations/supabase/client";
import { propertyName, bedSummary } from "@/lib/property-types";
import { KNOWN_CITIES } from "@/lib/cities";
import { LiveFeedCover } from "@/components/LiveFeedCover";
import { Community, SurveyInvitation } from "@/components/Community";
import { PublicPlans } from "@/components/subscription/PublicPlans";
import { Hero, Header, SearchFields, empty, type Search } from "@/components/rental-life/Hero";
import { AppShowcase } from "@/components/rental-life/AppShowcase";
import {
  Stories,
  Directory,
  Journey,
  Features,
  Roommates,
  BillSplit,
  FAQ,
  Symbols,
  Footer,
} from "@/components/rental-life/Sections";
import { useLandingMotion } from "@/components/rental-life/useLandingMotion";
import "@/components/rental-life/preview.css";

export const Route = createFileRoute("/")({
  component: MyrLanding,
  head: () => {
    const base = seo({
      title: "Rooms and PGs for rent | RentalOS",
      description:
        "Discover verified rooms and rental properties across India with no brokerage. Landlords get RentalOS Partner to manage rent, tenants, bills, deposits and maintenance in one place.",
      path: "/",
    });
    return {
      ...base,
      links: [...base.links, { rel: "preload", as: "image", href: "/rental-life/home.webp" }],
      scripts: [
        { type: "application/ld+json", children: JSON.stringify(organizationSchema()) },
        { type: "application/ld+json", children: JSON.stringify(websiteSchema()) },
      ],
    };
  },
});

type PublicRoom = {
  id: string;
  room_number: string;
  capacity: number;
  occupied_count: number;
  rent_amount: number;
  myr_photos: unknown;
  properties: {
    property_type: string | null;
    name: string;
    myr_address: string | null;
    myr_city: string | null;
    city: string | null;
    myr_cover_photos: unknown;
    verification_status: string | null;
  } | null;
};

const formatINR = (n: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(n);

function MyrLanding() {
  const { regional, winter } = usePeriod();
  const [user, setUser] = useState<string | null>(null);
  const [draft, setDraft] = useState(empty),
    [search, setSearch] = useState(empty);
  const [onlySaved, setOnlySaved] = useState(false);
  const [filters, setFilters] = useState<Search | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useLandingMotion(root);
  useEffect(() => {
    if (new URLSearchParams(location.search).get("saved") === "1") setOnlySaved(true);
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_, session) => setUser(session?.user.id ?? null));
    return () => subscription.unsubscribe();
  }, []);

  const filtersApplied = onlySaved
    ? empty
    : { ...search, where: search.where.trim().toLowerCase().replace(/\s+/g, " ") };
  const {
    data: rooms = [],
    isPending: loadingRooms,
    isError: roomsFailed,
    refetch: retryRooms,
  } = useQuery({
    queryKey: ["landing", "available-rooms", filtersApplied],
    gcTime: 180000,
    staleTime: 30000,
    retry: 1,
    queryFn: async ({ signal }) => {
      const controller = new AbortController();
      const cancel = () => controller.abort();
      signal.addEventListener("abort", cancel);
      const timer = setTimeout(cancel, 8000);
      try {
        const source = filtersApplied.where
          ? supabase.rpc("rentalos_search_rooms", {
              _q: filtersApplied.where,
              _city: "",
              _type: filtersApplied.kind,
            })
          : supabase.from("rooms");
        let query = source
          .select(
            "id, created_at, room_number, capacity, occupied_count, rent_amount, myr_deposit, cleaning_amount, additional_charges, water_per_person, electricity_per_unit, is_public, myr_available, myr_photos, properties!inner(locality:location_details->>locality, listing_details, name, property_type, myr_address, myr_city, city, myr_cover_photos, is_public_listing, verification_status)",
          )
          .eq("is_public", true)
          .eq("myr_available", true);
        if (!filtersApplied.where) {
          query = query.eq("properties.is_public_listing", true);
          if (filtersApplied.kind)
            query = query.eq("properties.property_type", filtersApplied.kind);
        }
        if (filtersApplied.rent) query = query.lte("rent_amount", Number(filtersApplied.rent));
        query = filtersApplied.sort
          ? query.order("rent_amount", { ascending: filtersApplied.sort === "low" })
          : query.order("created_at", { ascending: false });
        const { data, error } = await query.order("id").limit(60).abortSignal(controller.signal);
        if (error) throw error;
        return (data ?? []) as unknown as PublicRoom[];
      } finally {
        clearTimeout(timer);
        signal.removeEventListener("abort", cancel);
      }
    },
  });

  const cache = useQueryClient();
  const savedKey = ["landing-saved", user];
  const saved = useQuery({
    queryKey: savedKey,
    enabled: !!user,
    staleTime: 15000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("app_saved_rooms")
        .select("room_id")
        .eq("user_id", user!);
      if (error) throw error;
      return data.map((r) => r.room_id);
    },
  });
  const save = useMutation({
    mutationFn: async (roomId: string) => {
      if (!user) {
        window.location.assign(
          "/tenant/login?redirect=" + encodeURIComponent("/myr/room/" + roomId),
        );
        return;
      }
      const { error } = saved.data?.includes(roomId)
        ? await supabase.from("app_saved_rooms").delete().eq("room_id", roomId).eq("user_id", user)
        : await supabase.from("app_saved_rooms").insert({ room_id: roomId, user_id: user });
      if (error) throw error;
    },
    onSuccess: () => cache.invalidateQueries({ queryKey: savedKey }),
  });
  const options = [
    ...new Set(
      [
        ...KNOWN_CITIES,
        ...rooms.flatMap((r) => [cityOf(r), r.properties?.myr_address || ""]),
      ].filter(Boolean),
    ),
  ];
  const active = !!(search.where || search.kind || search.rent || search.sort);
  const entries = onlySaved ? rooms.filter((r) => !!user && saved.data?.includes(r.id)) : rooms;
  const city =
    entries[0] && entries.every((r) => cityOf(r) === cityOf(entries[0])) ? cityOf(entries[0]) : "";
  const show = (v: Search, savedOnly = false) => {
    const address = new URL(window.location.href);
    if (savedOnly) address.searchParams.set("saved", "1");
    else address.searchParams.delete("saved");
    address.hash = "homes";
    window.history.replaceState(window.history.state, "", address);
    setOnlySaved(savedOnly);
    setDraft(v);
    setSearch(v);
    setFilters(null);
    document.getElementById("homes")?.scrollIntoView({ block: "start" });
  };
  const [more, setMore] = useState(false);
  const [from] = useState(() => typeof window === "undefined" ? undefined :
    returning()?.filters as {draft:Search;search:Search;more:boolean;onlySaved:boolean}|undefined);
  useEffect(() => {
    if (!from) return;
    setSearch(from.search);
    setDraft(from.draft);
    setMore(from.more);
    setOnlySaved(from.onlySaved);
  }, [from]);
  return (
    <>
      <div
        className="rental-life"
        id="top"
        ref={root}
        data-frost={regional && winter ? "on" : undefined}
      >
        <Symbols />
        <Header
          signedIn={!!user}
          savedCount={saved.data?.length || 0}
          onlySaved={onlySaved}
          onSaved={() => show(empty, !onlySaved)}
        />
        <main id="main-content">
          <Hero
            draft={draft}
            setDraft={setDraft}
            search={show}
            options={options}
            location={search.where || (city && city !== "Jaipur" ? city : "")}
            modal={!!filters}
          />
          <VisitGuide />
          <OwnerIntro />
          <Stories />
          <Journey />
          <Features />
          <section className="wrap homes" id="homes" aria-labelledby="results">
            <div className="heading">
              <div>
                <h2 id="results" aria-live="polite">
                  {onlySaved
                    ? "Saved homes"
                    : active
                      ? entries.length + " matching " + (entries.length === 1 ? "home" : "homes")
                      : city
                        ? "Places in " + city
                        : "Available homes"}
                </h2>
                <p className="note">
                  Check availability, monthly rent and extra charges before a visit.
                </p>
              </div>
              <div className="tools">
                {(active || onlySaved) && (
                  <button className="text" onClick={() => show(empty)}>
                    {onlySaved ? "All homes" : "Clear all"}
                  </button>
                )}
                <button className="outline" onClick={() => setFilters(draft)}>
                  <svg>
                    <use href="#tune" />
                  </svg>
                  Filters
                </button>
                <a className="text" href="/myr/browse">
                  View live listings
                </a>
              </div>
            </div>
            {save.isError && <p role="alert">Could not update saved homes. Please try again.</p>}
            <div id="list" className="grid">
              {loadingRooms || (onlySaved && user && saved.isPending) ? (
                <div role="status" className="empty">
                  Finding available homes…
                </div>
              ) : roomsFailed || (onlySaved && saved.isError) ? (
                <div className="empty">
                  <button
                    className="outline"
                    onClick={() => {
                      void retryRooms();
                      if (user) void saved.refetch();
                    }}
                  >
                    Try loading homes again
                  </button>
                </div>
              ) : entries.length && regional ? (
                <RoomFlow rooms={entries.slice(0, more || onlySaved ? entries.length : 3)}
                  filters={{ draft, search, more, onlySaved }}
                  save={{ ids: saved.data, busy:save.isPending || (!!user && saved.isPending), toggle:id=>save.mutate(id) }}
                />
              ) : entries.length ? (
                entries.slice(0, more || onlySaved ? entries.length : 3).map((r, i) => {
                  const p = r.properties;
                  const photos =
                    Array.isArray(r.myr_photos) && r.myr_photos.length
                      ? r.myr_photos
                      : p?.myr_cover_photos;
                  const img =
                    Array.isArray(photos) && typeof photos[0] === "string" ? photos[0] : null;
                  const type = propertyName(p?.property_type) || "Room";
                  const name = (p?.name || type) + (cityOf(r) ? " · " + cityOf(r) : "");
                  const chosen = !!saved.data?.includes(r.id);
                  return (
                    <article
                      className="card"
                      key={r.id}
                      style={{ "--i": Math.min(i, 3) } as React.CSSProperties}
                    >
                      <a className="cardOpen" href={"/myr/room/" + r.id}>
                        <div className="scene">
                          <LiveFeedCover
                            target={{ kind: "room", id: r.id }}
                            fallback={img}
                            alt={name}
                            priority={i < 2}
                            preloadPreview={i < 2}
                            aspectClass=""
                            className="listing-cover"
                            expandOnClick={false}
                          />
                        </div>
                        <div className="cardline">
                          <h3>{name}</h3>
                          <span>
                            <b>{formatINR(r.rent_amount)}</b>
                            <small>{p?.property_type === "pg" ? " /bed" : ""} /mo</small>
                          </span>
                        </div>
                        <p>
                          <svg>
                            <use href="#bed" />
                          </svg>
                          {type}
                          {p?.property_type === "pg"
                            ? " · " + bedSummary(r.capacity, r.occupied_count)
                            : r.capacity > 0
                              ? " · " + r.capacity + (r.capacity === 1 ? " bed" : " beds")
                              : ""}
                        </p>
                      </a>
                      <button
                        className="save"
                        disabled={save.isPending || (!!user && saved.isPending)}
                        onClick={() => save.mutate(r.id)}
                        aria-pressed={chosen}
                        aria-label={(chosen ? "Unsave " : "Save ") + name}
                      >
                        <svg>
                          <use href="#heart" />
                        </svg>
                      </button>
                    </article>
                  );
                })
              ) : (
                <div className="empty">
                  <h3>
                    {onlySaved
                      ? "No saved homes here"
                      : active
                        ? "Try a different area or budget"
                        : "No homes are available right now"}
                  </h3>
                  {!user && onlySaved ? (
                    <a href="/tenant/login" className="cta">
                      Log in to see saved homes
                    </a>
                  ) : (
                    <button className="outline" onClick={() => show(empty)}>
                      Show available homes
                    </button>
                  )}
                </div>
              )}
            </div>
            {entries.length > 3 && !onlySaved && (
              <button className="text" style={{ marginTop: 14 }} onClick={() => setMore((v) => !v)}>
                {more ? "Show fewer homes" : "See all " + entries.length + " homes"}
              </button>
            )}
          </section>
          <Roommates />
          <div id="rentdesk" />
          <BillSplit />
          <Community editorial />
          <section id="pricing" className="pricing">
            <div className="wrap block reveal">
              <div className="label">RentalOS Partner subscriptions</div>
              <h2>
                Plans for <em>landlords.</em>
              </h2>
              <p className="intro">
                Tenants use RentalOS for free. Choose a plan for the properties you manage.
              </p>
              <PublicPlans editorial />
            </div>
          </section>
          <Directory />
          <AppShowcase />
          <FAQ />
        </main>
        <Footer />
        {filters && (
          <FilterDialog
            value={filters}
            change={setFilters}
            options={options}
            close={() => setFilters(null)}
            apply={show}
          />
        )}
      </div>
      <SurveyInvitation />
    </>
  );
}
function cityOf(r: PublicRoom) {
  return (r.properties?.myr_city || r.properties?.city || "")
    .trim()
    .toLowerCase()
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}
function FilterDialog({
  value,
  change,
  options,
  close,
  apply,
}: {
  value: Search;
  change: (v: Search) => void;
  options: string[];
  close: () => void;
  apply: (v: Search) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      id="panel"
      aria-labelledby="panelTitle"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <button className="close" aria-label="Close" onClick={close}>
        <svg>
          <use href="#close" />
        </svg>
      </button>
      <form
        id="filterForm"
        className="panel"
        onSubmit={(e) => {
          e.preventDefault();
          apply(value);
        }}
      >
        <h2 id="panelTitle">Filter rooms</h2>
        <SearchFields modal options={options} value={value} onChange={change} />
        <button className="cta">Show rooms</button>
        <button type="button" className="text" onClick={() => change(empty)}>
          Reset filters
        </button>
      </form>
    </dialog>
  );
}
