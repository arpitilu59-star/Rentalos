import { SiteNavbar } from "@/components/SiteNavbar";
import { PROPERTY_TYPES, propertyName } from "@/lib/property-types";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Search, MapPin, ShieldCheck, Sparkles, Building2, Home, Users, LayoutDashboard, UserCircle, ArrowRight } from "lucide-react";

export const Route = createFileRoute("/myr/")({ component: MyrHome });

function MyrHome() {
  const nav = useNavigate();
  const [city, setCity] = useState("");
  const [type, setType] = useState("");

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    nav({ to: "/myr/browse", search: { city: city || undefined, type: type || undefined } as never });
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteNavbar />
      {/* Hero */}
      <section className="relative">
        <div className="max-w-6xl mx-auto px-4 pt-10 pb-6 md:pt-16 md:pb-10 text-center">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-accent text-accent-foreground"><Sparkles className="size-3" /> Verified PGs, rooms & flats</div>
          <h1 className="mt-4 text-3xl md:text-5xl font-semibold tracking-tight">
            Find a room <em className="text-primary">near you.</em>
          </h1>
          <p className="mt-3 text-sm md:text-base text-muted-foreground max-w-xl mx-auto">
            Compare rooms, PGs and flats by rent and location. Contact the owner directly.
          </p>

          {/* Search */}
          <form onSubmit={submitSearch} className="mt-6 grid grid-cols-1 sm:grid-cols-[1fr_180px_auto] gap-2 max-w-2xl mx-auto bg-card border border-border rounded-2xl p-2 shadow-card">
            <div className="relative">
              <MapPin className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="City (Delhi, Bangalore…)" className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-background border border-input text-sm outline-none focus:ring-2 ring-ring/40" />
            </div>
            <select value={type} onChange={(e) => setType(e.target.value)} className="px-3 py-2.5 rounded-xl bg-background border border-input text-sm outline-none focus:ring-2 ring-ring/40">
              <option value="">All types</option>
              {PROPERTY_TYPES.map(key=><option value={key} key={key}>{propertyName(key)}</option>)}
            </select>
            <button className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-medium hover:opacity-90">
              <Search className="size-4" /> Search
            </button>
          </form>

          <div className="mt-3 text-xs text-muted-foreground flex items-center justify-center gap-4 flex-wrap">
            <span className="inline-flex items-center gap-1"><ShieldCheck className="size-3.5" /> Verified owners</span>
            <span className="inline-flex items-center gap-1"><Users className="size-3.5" /> 10-min booking lock</span>
            <span className="inline-flex items-center gap-1"><Home className="size-3.5" /> No brokerage</span>
          </div>
        </div>
      </section>

      {/* 3 role choices — main CTA */}
      <section className="max-w-6xl mx-auto px-4 py-6 md:py-10">
        <div className="text-center mb-6">
          <h2 className="text-xl md:text-2xl font-semibold tracking-tight">What would you like to do?</h2>
          <p className="text-sm text-muted-foreground mt-1">Choose the right portal for this visit.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 md:gap-4">
          {/* Browse / Tenant */}
          <Link to="/myr/browse" className="group rounded-2xl bg-card border border-border p-6 hover:border-primary hover:shadow-card transition text-left">
            <div className="size-11 rounded-xl bg-primary/10 text-primary grid place-items-center mb-3"><Search className="size-5" /></div>
            <div className="font-semibold">Browse properties</div>
            <p className="text-xs text-muted-foreground mt-1">Compare locations, photos and monthly rent before signing in.</p>
            <div className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-primary group-hover:gap-2 transition-all">Explore <ArrowRight className="size-3" /></div>
          </Link>

          {/* Tenant sign-in */}
          <Link to="/tenant/login" search={{ redirect: "/myr/browse" }} className="group rounded-2xl bg-card border border-border p-6 hover:border-primary hover:shadow-card transition text-left">
            <div className="size-11 rounded-xl bg-accent text-accent-foreground grid place-items-center mb-3"><UserCircle className="size-5" /></div>
            <div className="font-semibold">Sign in as Tenant</div>
            <p className="text-xs text-muted-foreground mt-1">Save rooms, contact owners and track booking requests.</p>
            <div className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-primary group-hover:gap-2 transition-all">Continue <ArrowRight className="size-3" /></div>
          </Link>

          {/* Landlord sign-in */}
          <Link to="/myr/onboard" search={{ role: "landlord" } as never} className="group rounded-2xl bg-foreground text-background border border-foreground p-6 hover:opacity-95 transition text-left">
            <div className="size-11 rounded-xl bg-background/15 text-background grid place-items-center mb-3"><Building2 className="size-5" /></div>
            <div className="font-semibold">Sign in as Landlord</div>
            <p className="text-xs text-background/70 mt-1">List your property, upload photos and respond to enquiries.</p>
            <div className="mt-4 inline-flex items-center gap-1 text-xs font-medium group-hover:gap-2 transition-all">List your property <ArrowRight className="size-3" /></div>
          </Link>
        </div>
      </section>

      {/* Browse by type */}
      <section className="max-w-6xl mx-auto px-4 pb-10">
        <h2 className="text-lg font-semibold mb-3">Browse by type</h2>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {PROPERTY_TYPES.map((t) => (
            <Link key={t} to="/myr/browse" search={{ type: t } as never} className="rounded-2xl bg-card border border-border p-5 text-center hover:border-primary hover:shadow-card transition">
              <div className="mx-auto size-10 rounded-xl bg-accent text-accent-foreground grid place-items-center mb-2"><Building2 className="size-5" /></div>
              <div className="text-sm font-medium ">{propertyName(t)}</div>
            </Link>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="max-w-6xl mx-auto px-4 pb-12">
        <h2 className="text-lg font-semibold mb-4 text-center">How it works</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {[
            { n: 1, t: "Search & shortlist", d: "Choose a city and property type. Review rent and extras." },
            { n: 2, t: "Connect with owner", d: "Ask about availability and send a booking request." },
            { n: 3, t: "Move in", d: "Confirm the terms and move-in date with the owner." },
          ].map((s) => (
            <div key={s.n} className="rounded-2xl bg-card border border-border p-5">
              <div className="size-7 rounded-full bg-primary text-primary-foreground grid place-items-center text-xs font-bold">{s.n}</div>
              <div className="mt-3 font-semibold text-sm">{s.t}</div>
              <p className="text-xs text-muted-foreground mt-1">{s.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Landlord CTA strip */}
      <section className="max-w-6xl mx-auto px-4 pb-16">
        <div className="rounded-3xl bg-gradient-to-br from-primary/15 via-accent to-background border border-border p-8 md:p-12 text-center">
          <h3 className="text-2xl md:text-3xl font-semibold tracking-tight">Do you have a property to rent?</h3>
          <p className="mt-2 text-sm md:text-base text-muted-foreground max-w-lg mx-auto">Publish your listing and receive enquiries directly.</p>
          <Link to="/myr/onboard" search={{ role: "landlord" } as never} className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-foreground text-background text-sm font-medium hover:opacity-90">
            <LayoutDashboard className="size-4" /> List your property
          </Link>
        </div>
      </section>

      <footer className="border-t border-border py-6 text-center text-xs text-muted-foreground">
        © {new Date().getFullYear()} RentalOS · MYR
      </footer>
    </div>
  );
}
