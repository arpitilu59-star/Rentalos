import { RoomFlow } from "@/components/rental-life/RoomFlow";
import { usePeriod } from "@/season27/web";
import { SiteNavbar } from "@/components/SiteNavbar";
import { LiveFeedCover } from "@/components/LiveFeedCover";
import photos from "@/lib/city-photos.json";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { MapPin } from "lucide-react";
import { getCityPage } from "@/lib/city-listing.functions";
import { KNOWN_CITIES, cityFromSlug, slugifyCity } from "@/lib/cities";
import { cityAbout } from "@/lib/city-about";
import { seo, jsonLd, breadcrumbSchema, SITE_URL } from "@/lib/seo";

const inr = (n: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);

export const Route = createFileRoute("/rooms-in/$city")({
  loader: async ({ params }) => {
    const { page } = await getCityPage({ data: { slug: params.city } });
    if (!page) throw notFound();
    return page;
  },
  head: ({ loaderData, params }) => {
    const slug = slugifyCity(params.city);
    const name = loaderData?.city ?? cityFromSlug(slug) ?? "your city";
    const path = `/rooms-in/${slug}`;
    if (!loaderData) return seo({ title: `Rooms in ${name}`, description: "", path, noindex: true });
    const price =
      loaderData.minRent != null ? ` Rent from ${inr(loaderData.minRent)}/month.` : "";
    const description =
      loaderData.total > 0
        ? `${loaderData.total} room${loaderData.total > 1 ? "s" : ""} and PG${loaderData.total > 1 ? "s" : ""} available for rent in ${name}.${price} Talk directly to owners — no brokerage on Rentalos.`
        : `Find rooms, PGs and flats for rent in ${name} on Rentalos. Listings appear here as owners publish them — no brokerage.`;
    const base = seo({
      title: `Rooms & PGs for rent in ${name}`,
      description,
      path,
      // Every city page is indexable: it carries its own "about the city" content even before listings exist.
    });
    const graph: Record<string, unknown>[] = [
      breadcrumbSchema([
        { name: "Home", path: "/" },
        { name: "Browse rentals", path: "/myr/browse" },
        { name: name, path },
      ]),
    ];
    if (loaderData.rooms.length)
      graph.push({
        "@context": "https://schema.org",
        "@type": "ItemList",
        name: `Rooms for rent in ${name}`,
        numberOfItems: loaderData.total,
        itemListElement: loaderData.rooms.map((r, i) => ({
          "@type": "ListItem",
          position: i + 1,
          url: `${SITE_URL}/myr/room/${r.id}`,
          name: r.title,
        })),
      });
    return { ...base, scripts: graph.map((g) => jsonLd(g).scripts[0]) };
  },
  notFoundComponent: () => (
    <div className="min-h-screen grid place-items-center bg-background px-4 text-center">
      <div>
        <h1 className="text-xl font-semibold">We don't have listings for this city yet</h1>
        <p className="text-sm text-muted-foreground mt-2">Browse rooms in other cities instead.</p>
        <Link to="/myr/browse" className="inline-block mt-4 text-primary font-medium hover:underline">
          Browse all rooms →
        </Link>
      </div>
    </div>
  ),
  component: CityPage,
});

function CityPage() {
  const { regional } = usePeriod();
  const d = Route.useLoaderData();
  const about = cityAbout(d.city);
  const place = photos.find((p) => slugifyCity(p.city) === slugifyCity(d.city));
  const faq: Array<[string, string]> = [
    [
      `How do I find a room for rent in ${d.city}?`,
      `Browse the ${d.city} listings on this page, open a room to see photos, rent, additional charges, amenities and the owner's rental terms, then send a booking request. You deal directly with the owner.`,
    ],
    [
      "Is there any brokerage on Rentalos?",
      "No. Rentalos connects tenants directly with property owners, so there is no broker commission.",
    ],
    [
      "What happens after I send a booking request?",
      "The owner reviews your request and accepts or rejects it. Before you send it you can read the owner's rental terms, which are saved with your request.",
    ],
  ];
  return (
    <div className="min-h-screen bg-background">
      <SiteNavbar />

      <main className="max-w-6xl mx-auto px-4 py-8">
        <nav aria-label="Breadcrumb" className="text-xs text-muted-foreground mb-3">
          <Link to="/" className="hover:underline">Home</Link> /{" "}
          <Link to="/myr/browse" className="hover:underline">Browse</Link> / {d.city}
        </nav>
        <section className="grid gap-5 items-center sm:grid-cols-[1.1fr_1fr] mb-7">
        <div>
        <h1 className="text-4xl sm:text-5xl tracking-tight">
          Rooms &amp; PGs for rent in <em className="text-primary">{d.city}</em>
        </h1>
        <p className="text-sm text-muted-foreground mt-2 max-w-2xl">
          {d.total > 0 ? (
            <>
              {d.total} room{d.total > 1 ? "s" : ""} available
              {d.minRent != null && d.maxRent != null && d.minRent !== d.maxRent
                ? `, from ${inr(d.minRent)} to ${inr(d.maxRent)} per month`
                : d.minRent != null
                  ? `, ${inr(d.minRent)} per month`
                  : ""}
              . Talk directly to owners — no brokerage.
            </>
          ) : (
            <>No rooms are live in {d.city} right now. Check back for new listings.</>
          )}
        </p>

        {d.localities.length > 0 && (
          <p className="text-xs text-muted-foreground mt-2">Areas: {d.localities.join(" · ")}</p>
        )}

        </div>
        {place && <figure>
          <img src={"/cities/"+slugifyCity(d.city)+".webp"} alt={place.landmark} className="rounded-2xl w-full aspect-[2/1] object-cover"/>
          <figcaption className="mt-2 text-xs text-muted-foreground">
            <a className="underline" href={place.source}>{place.landmark}</a> · {place.artist || "Wikimedia Commons"} · {place.licenseUrl?<a className="underline" href={place.licenseUrl}>{place.license}</a>:place.license} · cropped
          </figcaption>
        </figure>}
        </section>
        {regional && d.rooms.length ? (
          <RoomFlow rooms={d.rooms.map(r=>({...r.costs, id:r.id, title:r.title, rent_amount:r.rent, myr_photos:[r.cover], properties:{name:r.title, locality:r.areaName, city:d.city,property_type:r.type,listing_details:{rent_basis:r.basis}}}))}
            summary={room=><p className="text-center text-sm">{d.rooms.find(x=>x.id===room.id)?.amenities.join(" · ")}</p>} />
        ) : d.rooms.length > 0 ? (
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {d.rooms.map((r,i) => (
              <Link
                key={r.id}
                to="/myr/room/$id"
                params={{ id: r.id }}
                className="rounded-2xl bg-card border border-border overflow-hidden hover:shadow-elevated transition"
              >
                <LiveFeedCover target={{kind:"room",id:r.id}} alt={r.title} fallback={r.cover}
                  priority={i<2} preloadPreview={i<2} expandOnClick={false} aspectClass="aspect-[4/3]" />
                <div className="p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{r.title}</div>
                      <div className="text-xs text-muted-foreground truncate">
                        <MapPin className="size-3 inline -mt-0.5" /> {r.locality ? `${r.locality}, ` : ""}{d.city}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-semibold">{inr(r.rent)}</div>
                      <div className="text-[10px] text-muted-foreground">{r.type==="pg"?"per bed / month":"/ month"}</div>
                    </div>
                  </div>
                  {(r.type || r.amenities.length > 0) && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {r.type && <span className="text-[11px] rounded-full bg-primary/10 text-primary px-2 py-0.5 capitalize">{r.type}</span>}
                      {r.amenities.map((a) => (
                        <span key={a} className="text-[11px] rounded-full bg-muted px-2 py-0.5">{a}</span>
                      ))}
                    </div>
                  )}
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="mt-6 rounded-2xl border border-border bg-card p-6 text-sm">
            <Link to="/myr/browse" className="text-primary font-medium hover:underline">
              Browse rooms in other cities →
            </Link>
          </div>
        )}

        {d.total > d.rooms.length && (
          <div className="mt-5">
            <Link
              to="/myr/browse"
              search={{ city: d.city } as never}
              className="text-primary font-medium text-sm hover:underline"
            >
              See all {d.total} rooms in {d.city} →
            </Link>
          </div>
        )}

        <section className="mt-10 rounded-2xl border border-border bg-card p-5" aria-labelledby="about-city">
          <h2 id="about-city" className="text-lg font-semibold">{about.heading}</h2>
          {about.paragraphs.map((p) => (
            <p key={p} className="text-sm text-muted-foreground mt-2 max-w-3xl">{p}</p>
          ))}
        </section>

        <section className="mt-10">
          <h2 className="text-lg font-semibold">Renting in {d.city}: common questions</h2>
          <div className="mt-3 space-y-3">
            {faq.map(([q, a]) => (
              <div key={q} className="rounded-xl border border-border bg-card p-4">
                <h3 className="text-sm font-medium">{q}</h3>
                <p className="text-sm text-muted-foreground mt-1">{a}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-10">
          <h2 className="text-lg font-semibold">Rooms in other cities</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {(d.otherCities.length
              ? d.otherCities.map((c) => ({ slug: c.slug, name: `${c.name} (${c.count})` }))
              : KNOWN_CITIES.filter((c) => slugifyCity(c) !== d.slug).slice(0, 12).map((c) => ({ slug: slugifyCity(c), name: c }))
            ).map((c) => (
              <Link
                key={c.slug}
                to="/rooms-in/$city"
                params={{ city: c.slug }}
                className="text-xs rounded-full border border-border px-3 py-1.5 hover:bg-accent"
              >
                {c.name}
              </Link>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
