import { BrandWordmark } from "@/components/BrandWordmark";
import { bedSummary } from "@/lib/property-types";
import {Community} from "@/components/Community";
import { useQuery } from "@tanstack/react-query";

import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { seo, organizationSchema, websiteSchema } from "@/lib/seo";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  Search,
  MapPin,
  ShieldCheck,
  Building2,
  Users,
  Linkedin,
  Instagram,
  MessageCircle,
  Download,
  AlertTriangle,
  CalendarClock,
  Bell,
  ArrowRight,
  IndianRupee,
  Check,
  Wrench,
  FileText,
} from "lucide-react";

import { KNOWN_CITIES, slugifyCity } from "@/lib/cities";
import { CityGallery } from "@/components/CityGallery";
import { SiteNavbar } from "@/components/SiteNavbar";
import { LiveFeedCover } from "@/components/LiveFeedCover";
import { supportWhatsAppUrl } from "@/lib/support";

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
    property_type: string|null;
    name: string;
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
  const nav = useNavigate();
  const [budget,setBudget]=useState("");
  const [city, setCity] = useState("");
  const [signedIn, setSignedIn] = useState(false);


  const [activeCity, setActiveCity] = useState<string | null>(null);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSignedIn(!!session);
    });
    return () => subscription.unsubscribe();
  }, []);

  const { data: rooms = [], isPending: loadingRooms, isError: roomsFailed, refetch: retryRooms } = useQuery({
    queryKey: ["landing", "available-rooms"],
    staleTime: 30000,
    retry: 1,
    queryFn: async ({ signal }) => {
      const controller = new AbortController();
      const cancel = () => controller.abort();
      signal.addEventListener("abort", cancel);
      const timer = setTimeout(cancel, 8000);
      try {
        const { data, error } = await supabase
          .from("rooms")
          .select("id, room_number, capacity, occupied_count, rent_amount, myr_photos, properties!inner(name, property_type, myr_city, city, myr_cover_photos, is_public_listing, verification_status)")
          .eq("is_public", true)
          .eq("myr_available", true)
          .eq("properties.is_public_listing", true)
          .limit(60)
          .abortSignal(controller.signal);
        if (error) throw error;
        return (data ?? []) as unknown as PublicRoom[];
      } finally {
        clearTimeout(timer);
        signal.removeEventListener("abort", cancel);
      }
    },
  });

  const cities = useMemo(() => {
    const set = new Set<string>();
    rooms.forEach((r) => {
      const c = r.properties?.myr_city || r.properties?.city;
      if (c) set.add(c);
    });
    return Array.from(set).slice(0, 8);
  }, [rooms]);

  const visibleRooms = useMemo(() => {
    const filtered = activeCity
      ? rooms.filter((r) => (r.properties?.myr_city || r.properties?.city) === activeCity)
      : rooms;
    return filtered.slice(0, 8);
  }, [rooms, activeCity]);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    nav({ to: "/myr/browse", search: { q: city.trim() || undefined, city: activeCity || undefined, maxRent: Number(budget)>0 ? Number(budget) : undefined } as never });
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-card focus:p-3 focus:ring-2 focus:ring-ring"
      >
        Skip to content
      </a>
      <SiteNavbar />

        {signedIn && (
          <div
            className="bg-accent/60 border-b border-border overflow-hidden"
          >
            <div className="max-w-6xl mx-auto px-4 py-2 text-sm flex items-center justify-between">
              <Link to="/tenant/login" className="font-medium text-primary hover:underline">Tenant portal</Link>
              <Link to="/landlord/login" className="font-medium text-primary hover:underline">Landlord dashboard</Link>
            </div>
          </div>
        )}

      <main id="main-content">
        <section className="mx-auto max-w-6xl px-4 pb-4 pt-7 md:pt-10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-3xl font-semibold leading-tight tracking-tight text-primary md:text-5xl">Find rooms and PGs near you</h1>
            <Link to="/landlord/login" className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary hover:underline">List a property <ArrowRight className="size-4"/></Link>
          </div>
          <p className="mt-2 text-muted-foreground">Compare rent, extra charges and house rules before you visit.</p>
            <form
              onSubmit={submitSearch}
              role="search"
              className="mt-6 grid grid-cols-1 sm:grid-cols-[1fr_9rem_auto] gap-2 max-w-3xl bg-card border border-border rounded-2xl p-2 shadow-card"
            >
              <div className="relative">
                <MapPin
                  className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <label htmlFor="hero-city" className="sr-only">
                  City or locality
                </label>
                <input
                  id="hero-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="City or locality (e.g. Jaipur, Mansarovar)"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-background border border-input text-sm outline-none focus:ring-2 ring-ring/40"
                />
              </div>
              <input aria-label="Maximum monthly rent in rupees" type="number" min="1" placeholder="Max rent (₹)" value={budget} onChange={e=>setBudget(e.target.value)} className="min-w-0 rounded-xl border border-input bg-background px-3 py-2.5 text-sm"/>
            <button className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 ring-ring/60">
                <Search className="size-4" /> Search rooms
              </button>
            </form>
        </section>
        {/* MARKETPLACE */}
        <section className="max-w-6xl mx-auto px-4 py-4">
          <div className="flex items-end justify-between gap-3 flex-wrap">
            <div>
              <h2 className="text-2xl md:text-3xl font-semibold tracking-tight">
                {activeCity ? "Rooms available in "+activeCity : "Available rooms"}
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Open a listing to review the room, monthly costs and terms.
              </p>
            </div>
            <Link to="/myr/browse" className="text-sm font-medium text-primary hover:underline">
              See all rooms →
            </Link>
          </div>

          {cities.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter by city">
              <button
                onClick={() => setActiveCity(null)}
                aria-pressed={!activeCity}
                className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${!activeCity ? "bg-primary text-primary-foreground border-primary" : "border-border hover:bg-accent"}`}
              >
                All cities
              </button>
              {cities.map((c) => (
                <button
                  key={c}
                  onClick={() => setActiveCity(c)}
                  aria-pressed={activeCity === c}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${activeCity === c ? "bg-primary text-primary-foreground border-primary" : "border-border hover:bg-accent"}`}
                >
                  {c}
                </button>
              ))}
            </div>
          )}

          <div className="mt-5 flex overflow-x-auto snap-x snap-mandatory gap-4 pb-4 max-sm:[&>*]:w-[82%] max-sm:[&>*]:shrink-0 max-sm:[&>*]:snap-start sm:grid sm:grid-cols-2 md:grid-cols-4 sm:overflow-visible">
            {loadingRooms ? (
              Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="rounded-2xl border border-border overflow-hidden">
                  <div className="aspect-[4/3] bg-muted motion-safe:animate-pulse" />
                  <div className="p-3 space-y-2">
                    <div className="h-4 w-1/2 bg-muted rounded motion-safe:animate-pulse" />
                    <div className="h-3 w-2/3 bg-muted rounded motion-safe:animate-pulse" />
                  </div>
                </div>
              ))
            ) : roomsFailed && rooms.length === 0 ? (
              <div role="alert" className="col-span-full p-6 text-center">
                Couldn’t load available rooms.{" "}
                <button type="button" className="font-semibold text-primary underline" onClick={() => void retryRooms()}>
                  Try again
                </button>
              </div>
            ) : visibleRooms.length === 0 ? (
              <div className="col-span-full rounded-2xl border border-dashed border-border p-10 text-center text-muted-foreground">
                No rooms in this city yet.{" "}
                <Link to="/myr/browse" className="text-primary font-medium">
                  Browse all rooms
                </Link>
                .
              </div>
            ) : (
              visibleRooms.map((r, i) => <RoomCard priority={i < 2} key={r.id} r={r} />)
            )}
          </div>
        </section>

        <section id="how-it-works" className="mx-auto grid max-w-6xl gap-4 px-4 py-7 md:grid-cols-2">
          <article className="rounded-3xl border bg-card p-6">
            <h2 className="text-2xl font-semibold">Before you request a room</h2>
            <p className="my-3 text-muted-foreground">Check the rent, recurring charges and electricity rate. Read the house rules before requesting a visit. The landlord still needs to approve your request.</p>
            <a className="font-semibold text-primary underline" href={visibleRooms[0]?"/myr/room/"+visibleRooms[0].id:"/how-it-works"}>{visibleRooms[0]?"Check costs for "+visibleRooms[0].properties?.name:"How it works"}</a>
          </article>
          <article id="roommates" className="rounded-3xl border bg-accent/50 p-6">
            <h2 className="text-2xl font-semibold">Find a roommate</h2>
            <p className="my-3 text-muted-foreground">Compare budgets, sleep schedules and food preferences. Accept a chat before sharing your room listing. Your profile keeps your phone and email private.</p>
            <Link to="/myr/roommates" className="font-semibold text-primary underline">Find a roommate</Link>
          </article>
        </section>
        <section id="rentdesk" className="mx-auto max-w-6xl px-4 py-5">
          <div className="grid items-center gap-6 rounded-3xl bg-primary p-7 text-primary-foreground sm:grid-cols-[1fr_14rem]">
            <div>
              <p className="text-sm font-semibold">RentalOS Partner</p>
              <h2 className="mt-2 text-2xl font-semibold">Check the reading before you send the bill.</h2>
              <p className="mt-3 max-w-lg">Review the meter photo, split electricity between PG tenants and send a separate bill to each person.</p>
              <div className="mt-5 flex gap-5 font-semibold"><a href="/for-landlords" className="underline">Explore Partner</a><a href="/pricing" className="underline">Pricing</a></div>
            </div>
            <div className="rounded-2xl bg-card p-5 text-foreground"><small>Example · 2 occupied beds</small><p className="my-2 text-xl font-semibold">25 units × ₹10</p><p className="border-t pt-3">₹125 per tenant</p></div>
          </div>
        </section>
        <Community/>
        <CityGallery />
        {/* Crawlable links to every city landing page */}
        <section className="max-w-6xl mx-auto px-4 py-10" aria-labelledby="cities-h">
          <h2 id="cities-h" className="text-lg font-semibold">
            Find rooms &amp; PGs by city
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {KNOWN_CITIES.map((c) => (
              <Link
                key={c}
                to="/rooms-in/$city"
                params={{ city: slugifyCity(c) }}
                className="text-xs rounded-full border border-border px-3 py-1.5 hover:bg-accent"
              >
                Rooms in {c}
              </Link>
            ))}
          </div>
        </section>
      </main>
      <footer className="border-t border-border">
        <section id="android-apps" aria-labelledby="android-apps-title" className="bg-accent/40">
          <div className="mx-auto max-w-6xl px-4 py-8">
            <h2 id="android-apps-title" className="mb-4 text-xl font-semibold">Download the Android apps</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { name: "RentalOS", audience: "Tenant", logo: "rentalos", path: "tenant" },
                { name: "RentalOS Partner", audience: "Landlord", logo: "partner", path: "landlord" },
              ].map(({ name, audience, logo, path }) => (
                <a key={path} href={`/downloads/${path}.apk`}
                  className="group flex items-center gap-4 rounded-2xl border border-border bg-card p-4 shadow-sm hover:border-primary focus-visible:outline-primary">
                  <img src={`/brand/${logo}.webp`} alt="" loading="lazy" width="52" height="52" className="size-13 rounded-lg object-contain" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-semibold">{name}</span>
                    <span className="text-sm text-muted-foreground">Download {audience.toLowerCase()} APK</span>
                  </span>
                  <Download aria-hidden="true" className="size-5 shrink-0 text-primary" />
                </a>
              ))}
            </div>
          </div>
        </section>
        <div className="max-w-6xl mx-auto px-4 py-8 grid sm:grid-cols-[1.2fr_2fr] gap-6 text-sm">
          <div>
            <BrandWordmark/>
            <p className="text-xs text-muted-foreground mt-1 max-w-xs">
              Rental discovery and rental management, together.
            </p>
          </div>
          <nav
            aria-label="Footer"
            className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-muted-foreground"
          >
            <Link to="/myr/browse" className="hover:text-foreground">
              Find Rentals
            </Link>
            <a href="/rental-policy" className="hover:text-foreground">Rental policy</a>
            <a href="/for-landlords" className="hover:text-foreground">
              RentalOS Partner
            </a>
            <Link to="/pricing" className="hover:text-foreground">
              Pricing
            </Link>
            <a href="/how-it-works" className="hover:text-foreground">
              How It Works
            </a>
            <Link to="/about" className="hover:text-foreground">
              About
            </Link>
            <Link to="/contact" className="hover:text-foreground">
              Contact
            </Link>
            <a
              href="https://www.linkedin.com/company/smartpg/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:text-foreground"
            >
              <Linkedin className="size-3.5" /> LinkedIn
            </a>
            <a href="https://www.instagram.com/official_rentalos/" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 hover:text-foreground">
              <Instagram aria-hidden="true" className="size-4" /> Instagram
            </a>
            <a href={supportWhatsAppUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 hover:text-foreground">
              <MessageCircle aria-hidden="true" className="size-4" /> WhatsApp chat
            </a>
          </nav>
        </div>
        <div className="border-t border-border py-4 text-center text-[11px] text-muted-foreground">
          © {new Date().getFullYear()} RentalOS · Powered by RentalOS Partner
        </div>
      </footer>
    </div>
  );
}

function RoomCard({ r, compact = false, priority = false }: { r: PublicRoom; compact?: boolean; priority?: boolean }) {
  const photos = Array.isArray(r.myr_photos) && r.myr_photos.length>0
    ? (r.myr_photos as string[])
    : Array.isArray(r.properties?.myr_cover_photos)
      ? (r.properties!.myr_cover_photos as string[])
      : [];
  const location = r.properties?.myr_city || r.properties?.city || "";
  return (
    <a href={"/myr/room/"+r.id}
      className="group block min-w-0 rounded-2xl overflow-hidden bg-card border border-border hover:shadow-elevated transition-shadow focus-visible:outline-none focus-visible:ring-2 ring-ring/60"
    >
      <div className="relative">
        <LiveFeedCover
          priority={priority}
          target={{ kind: "room", id: r.id }}
          fallback={photos[0]}
          alt={r.properties?.name || undefined}
          aspectClass="aspect-[4/3]"
          expandOnClick={false}
        />
        {r.properties?.verification_status === "verified" && (
          <div className="absolute top-2 right-2 inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-primary text-primary-foreground">
            <ShieldCheck className="size-3" /> Property verified
          </div>
        )}
      </div>
      <div className={compact ? "p-2.5" : "p-3"}>
        <div className="font-semibold flex flex-wrap items-baseline gap-1 tabular-nums [overflow-wrap:anywhere]">
          {formatINR(Number(r.rent_amount))}
          <span className="text-muted-foreground font-normal text-xs">{r.properties?.property_type==="pg" ? "/ bed / month" : "/ month"}</span>
        </div>
        {r.properties?.property_type==="pg" && <p className="text-xs font-medium text-primary">{bedSummary(r.capacity,r.occupied_count)}</p>}
        <div className="text-xs text-muted-foreground break-words mt-0.5">
          <MapPin className="size-3 inline -mt-0.5" aria-hidden />{" "}
          {location || "Location on request"}
        </div>
        {!compact && (
          <div className="mt-2 text-xs font-medium text-primary group-hover:underline">
            View space & costs →
          </div>
        )}
      </div>
    </a>
  );
}
