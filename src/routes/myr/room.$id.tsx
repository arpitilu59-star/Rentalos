import { usePeriod } from "@/season27/web";
import { FeatureStack } from "@/components/rental-life/FeatureStack";
import { useRoomArrival } from "@/components/rental-life/CardMotion";
import { BrandWordmark } from "@/components/BrandWordmark";
import { unitNumber } from "@/lib/property-types";
import { bedSummary } from "@/lib/property-types";
import {Places} from "@/components/Places";
import {RentalCost} from "@/components/RentalCost";
import { nonResidential, propertySummary } from "@/lib/property-types";
import { RoomSaveButton } from "@/components/RoomSaveButton";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { createBooking, getRoomOffer } from "@/lib/bookings.functions";
import { getPublicTerms } from "@/lib/terms.functions";
import { TermsGate, type GateValue } from "@/components/terms/TermsGate";
import { PublicTermsSection } from "@/components/terms/PublicTermsSection";
import type { Terms } from "@/lib/terms/schema";
import { reportMismatch, listRoomReviews } from "@/lib/trust.functions";
import {
  ArrowLeft,
  MapPin,
  ShieldCheck,
  Loader2,
  BedDouble,
  CheckCircle2,
  Flag,
  Star,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import { LiveFeedCover } from "@/components/LiveFeedCover";
import { roomProfileLabel } from "@/lib/room-profile";
import { LivePhotoStrip } from "@/components/LivePhotoStrip";
import { getPublicRoom } from "@/lib/public-listing.functions";
import { seo, SITE_URL, breadcrumbSchema } from "@/lib/seo";
import { slugifyCity } from "@/lib/cities";

export const Route = createFileRoute("/myr/room/$id")({
  component: RoomDetail,
  // Server-side load so listing metadata is real and unique per room,
  // visible to crawlers rather than only appearing after hydration.
  loader: ({ params }) => getPublicRoom({ data: { id: params.id } }),
  head: ({ loaderData, params }) => {
    const r = loaderData?.room;
    if (!r) {
      return seo({
        title: "Room not available",
        description: "This listing is no longer available on Rentalos.",
        path: `/myr/room/${params.id}`,
        noindex: true,
      });
    }

    const where = [r.locality, r.city].filter(Boolean).join(", ");
    const kind = r.propertyType ? r.propertyType.toUpperCase() : "Room";
    const rent = `₹${r.rent_amount.toLocaleString("en-IN")}/month`;

    const title = where ? `${kind} for rent in ${where} — ${rent}` : `${kind} for rent — ${rent}`;

    const parts = [
      `${r.propertyName}, Room ${unitNumber(r.room_number)}`,
      where ? `in ${where}` : null,
      `Rent ${rent}`,
      "no separate landlord deposit",
      r.amenities.length ? `Amenities: ${r.amenities.slice(0, 5).join(", ")}` : null,
      r.verified ? "Owner-verified listing" : null,
      "No brokerage on Rentalos.",
    ].filter(Boolean);

    const base = seo({
      title,
      description: parts.join(" · ").slice(0, 300),
      path: `/myr/room/${params.id}`,
    });

    return {
      ...base,
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify(
            breadcrumbSchema([
              { name: "Home", path: "/" },
              { name: "Browse rentals", path: "/myr/browse" },
              ...(r.city ? [{ name: r.city, path: `/rooms-in/${slugifyCity(r.city)}` }] : []),
            ]),
          ),
        },
        {
          // Accommodation describes exactly what's visible on the page.
          // No ratings/reviews/availability are asserted — none exist.
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "Accommodation",
            name: `${r.propertyName} · Room ${unitNumber(r.room_number)}`,
            url: `${SITE_URL}/myr/room/${params.id}`,
            ...(r.description ? { description: r.description } : {}),
            ...(where
              ? {
                  address: {
                    "@type": "PostalAddress",
                    ...(r.locality ? { streetAddress: r.locality } : {}),
                    ...(r.city ? { addressLocality: r.city } : {}),
                    addressCountry: "IN",
                  },
                }
              : {}),
            ...(r.amenities.length
              ? {
                  amenityFeature: r.amenities.map((a: string) => ({
                    "@type": "LocationFeatureSpecification",
                    name: a,
                    value: true,
                  })),
                }
              : {}),
          }),
        },
      ],
    };
  },
});

type RoomDetailData = {
  id: string;
  room_number: string;
  capacity: number;
  occupied_count: number;
  rent_amount: number;
  additional_charges?: { label: string; amount: number }[];
  electricity_per_unit?: number;
  water_per_person?: number;
  cleaning_amount?: number;
  myr_amenities: string[] | null;
  occupant_type?: string | null;
  room_size?: string | null;
  myr_description: string | null;
  myr_deposit: number | null;
  myr_photos: unknown;
  properties: {
    id: string;
    name: string;
    myr_city: string | null;
    myr_address: string | null;
    city: string | null;
    address: string | null;
    myr_description: string | null;
    property_type: string | null;
    listing_details?: unknown;
  } | null;
};

const formatINR = (n: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(n);
const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

function RoomDetail() {
  const { id } = Route.useParams();
  const { regional } = usePeriod();
  const nav = useNavigate();
  const doReport = useServerFn(reportMismatch);

  const doListReviews = useServerFn(listRoomReviews);

  const r = Route.useLoaderData().details as unknown as RoomDetailData | undefined;
  const arrival = useRoomArrival(id, regional && !!r);
  const [showBook, setShowBook] = useState(false);
  const [verifiedAt, setVerifiedAt] = useState<string | null>(null);
  const [showReport, setShowReport] = useState(false);

  useEffect(() => setVerifiedAt(null),[id]);

  const onBook = async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) {
      const redirect = `/myr/room/${id}?book=1`;
      window.location.href = `/tenant/login?redirect=${encodeURIComponent(redirect)}`;
      return;
    }
    setShowBook(true);
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const u = new URL(window.location.href);
    if (u.searchParams.get("book") === "1") setShowBook(true);
  }, []);

  if (!r)
    return (
      <div className="min-h-screen grid place-items-center bg-background text-sm">
        Room not available.
      </div>
    );

  const photos = Array.isArray(r.myr_photos) ? r.myr_photos.filter((p):p is string=>typeof p==="string" && /^https:\/\//i.test(p)) : [];
  const location =
    r.properties?.myr_address ||
    r.properties?.address ||
    r.properties?.myr_city ||
    r.properties?.city;

  const reportLink = (
        <div>
          <button
            onClick={() => setShowReport(true)}
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-destructive"
          >
            <Flag className="size-3.5" /> Visit karke lagta hai kuch match nahi karta? Report karein
          </button>
        </div>
  );
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card/60 backdrop-blur sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 h-16 md:h-20 flex items-center justify-between">
          <button
            onClick={() => arrival.from.current ? history.back() : nav({ to: "/myr/browse" })}
            className="inline-flex items-center gap-1 text-sm hover:underline"
          >
            <ArrowLeft className="size-4" /> Back
          </button>
          <Link to="/" aria-label="RentalOS home"><BrandWordmark /></Link>
          <RoomSaveButton roomId={id} />
          <Link to="/tenant" className="hidden sm:block text-sm px-3 py-1.5 rounded-md hover:bg-accent">
            Tenant portal
          </Link>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 py-6 space-y-6">
        <div ref={arrival.ref} className="grid md:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] gap-6 md:gap-10 items-start">
          <div className="min-w-0 space-y-3">
            <LiveFeedCover
              key={r.id}
              target={{ kind: "room", id: r.id }}
              fallback={photos[0] || null}
              alt={r.properties?.name || undefined}
              aspectClass="aspect-[4/5] max-h-[68dvh] w-full"
              className="rounded-3xl data-[missing=true]:aspect-[1.5]"
              mode="full"
              priority
              onVerification={setVerifiedAt}
            />
            {photos.length>0 && <div className="flex gap-2 overflow-x-auto snap-x">
              {photos.map((p,i) => (
                <a href={p} target="_blank" rel="noreferrer" key={i} className="shrink-0 snap-start w-32 aspect-[4/3] bg-muted overflow-hidden rounded-xl">
                  <img src={p} alt={"Room photo "+(i+1)} loading="lazy" className="w-full h-full object-cover" />
                </a>
              ))}
            </div>}
            <LivePhotoStrip key={r.id} roomId={r.id} />
          </div>
          <div className="space-y-5 min-w-0">
        {roomProfileLabel(r) && (
          <div className="inline-flex items-center rounded-full bg-primary/10 text-primary text-sm font-medium px-3 py-1">
            {roomProfileLabel(r)}
          </div>
        )}

        <div className="space-y-4">
          <div>
            {r.properties?.property_type && (
              <div className="text-xs uppercase tracking-wide text-primary font-medium">
                {propertySummary(r.properties.property_type,r.properties.listing_details)}
              </div>
            )}
            <h1 className="text-3xl md:text-4xl mt-1 break-words">
              {r.properties?.name} · {nonResidential(r.properties?.property_type) ? "Unit" : "Room"} {unitNumber(r.room_number)}
            </h1>
            {location && (
              <div className="text-sm text-muted-foreground mt-1">
                <MapPin className="size-3.5 inline -mt-0.5" /> {location}
              </div>
            )}
          </div>
          <div className="space-y-1">
            <div className="text-2xl font-semibold">{formatINR(Number(r.rent_amount))}{r.properties?.property_type==="pg" && " per bed"}</div>
            {r.properties?.property_type==="pg" && <p className="text-sm">{bedSummary(r.capacity,r.occupied_count)} · {formatINR(r.capacity*r.rent_amount)} for all beds</p>}
            <div className="text-xs text-muted-foreground">per month</div>
            <a href="/rental-policy" className="text-xs text-primary underline">₹500 hold · planned</a>
            {verifiedAt ? (
              <>
                <div className="mt-2 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-accent text-xs">
                  <ShieldCheck className="size-3 text-primary" /> Verified room video
                </div>
                <div className="text-[10px] text-muted-foreground mt-1">
                  Last verified on {formatDate(verifiedAt)}
                </div>
              </>
            ) : (
              <div className="mt-2 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-muted text-xs text-muted-foreground">
                Verification pending
              </div>
            )}
          </div>
        </div>

        {!regional && <RentalCost room={r}/>}
          </div>
        </div>
        {/* #9 — money-back guarantee, policy text only */}
        <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 flex items-start gap-2.5 text-xs">
          <Wallet className="size-4 text-primary shrink-0 mt-0.5" />
          <div>
            <span className="font-medium text-foreground">First-visit guarantee:</span>{" "}
            <span className="text-muted-foreground">
              Agar ye room actual mein online dikhaye gaye jaisa na ho, hume batayein — first
              booking ka token/booking amount refund kiya jaayega.
            </span>
          </div>
        </div>

        {(r.myr_description || r.properties?.myr_description) && (
          <p className="text-sm leading-relaxed text-foreground/90 whitespace-pre-line">
            {r.myr_description || r.properties?.myr_description}
          </p>
        )}

        <FeatureStack enabled={regional} summary={<>
          <span>{r.properties?.myr_city||r.properties?.city}</span>
          <strong>{r.properties?.name} · {unitNumber(r.room_number)}</strong>
          <p>{formatINR(r.rent_amount)} / month</p>
          <a href="/rental-policy">Read rental policy ↗</a>
        </>}>
        {regional && <RentalCost room={r}/>}
        {!regional && <Places roomId={id}/>}
        {r.myr_amenities && r.myr_amenities.length > 0 && (
          <section>
            <h2 className="font-semibold mb-2">Amenities</h2>
            <div className="flex flex-wrap gap-2">
              {r.myr_amenities.map((a) => (
                <span
                  key={a}
                  className="text-xs px-2.5 py-1 rounded-full bg-secondary text-secondary-foreground inline-flex items-center gap-1"
                >
                  <CheckCircle2 className="size-3" /> {a}
                </span>
              ))}
            </div>
          </section>
        )}

        {regional && <Places roomId={id}/>}
        {!regional && reportLink}
        {/* Location — uses only the address already shown publicly on this listing */}
        {location && (
          <section aria-labelledby="find-us">
            <h2 id="find-us" className="font-semibold mb-1">
              Find us easily
            </h2>
            <p className="text-xs text-muted-foreground mb-3">
              See where the property is and get directions before you visit.
            </p>
            <div className="rounded-xl border border-border bg-card p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm min-w-0">
                <MapPin className="size-4 inline -mt-0.5 text-primary" aria-hidden /> {location}
              </div>
              <div className="flex gap-2 text-xs">
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-lg border border-border hover:bg-accent"
                >
                  Open in Maps
                </a>
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(location)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground font-medium"
                >
                  Get Directions
                </a>
              </div>
            </div>
          </section>
        )}

        <section aria-labelledby="room-faq">
          <h2 id="room-faq" className="font-semibold mb-2">
            Frequently asked questions
          </h2>
          <div className="rounded-xl border border-border divide-y divide-border bg-card">
            {[
              [
                "How do I book this room?",
                "Tap “Book this room”. You'll sign in as a tenant and your request goes straight to the landlord — no broker.",
              ],
              [
                "Is the video real?",
                "Videos marked verified were recorded live at the property and checked by RentalOS.",
              ],
              [
                "What happens after I book?",
                "Your rent bills, due dates, rental terms and maintenance requests all live in your RentalOS tenant account.",
              ],
            ].map(([q, a]) => (
              <details key={q} className="group px-4 py-3 text-sm">
                <summary className="cursor-pointer font-medium list-none flex justify-between gap-2">
                  {q}
                  <span
                    aria-hidden
                    className="text-muted-foreground group-open:rotate-45 transition-transform"
                  >
                    +
                  </span>
                </summary>
                <p className="mt-2 text-muted-foreground">{a}</p>
              </details>
            ))}
          </div>
        </section>

        <PublicTermsSection
          propertyId={r.properties?.id ?? null}
          rent={Number(r.rent_amount)}
          deposit={0}
        />

        {/* #7 — reviews, including "did it match what you saw online" */}
        <ReviewsSection roomId={r.id} doListReviews={doListReviews} />
        </FeatureStack>
        {regional && reportLink}

        <div className="sticky bottom-4 max-w-md mx-auto">
          <button
            onClick={onBook}
            className="w-full inline-flex items-center justify-center gap-2 text-sm px-4 py-3 rounded-xl bg-primary text-primary-foreground shadow-elevated font-medium"
          >
            <BedDouble className="size-4" /> Book this room
          </button>
        </div>
      </div>

      {showBook && (
        <BookModal
          roomId={id}
          propertyId={r.properties?.id ?? null}
          rent={Number(r.rent_amount)}
          deposit={0}
          roomProfile={roomProfileLabel(r)}
          onClose={() => setShowBook(false)}
          onDone={() => nav({ to: "/tenant" })}
        />
      )}
      {showReport && (
        <ReportModal roomId={id} doReport={doReport} onClose={() => setShowReport(false)} />
      )}
    </div>
  );
}

function ReportModal({
  roomId,
  doReport,
  onClose,
}: {
  roomId: string;
  doReport: ReturnType<typeof useServerFn<typeof reportMismatch>>;
  onClose: () => void;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await doReport({ data: { room_id: roomId, note } });
      setDone(true);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 grid place-items-center p-4">
      <div className="bg-card border border-border rounded-2xl w-full max-w-md shadow-elevated p-6">
        {done ? (
          <>
            <div className="flex items-center gap-2 font-semibold">
              <ShieldAlert className="size-5 text-primary" /> Report submit ho gaya
            </div>
            <p className="text-sm text-muted-foreground mt-2">
              Hamari team is listing ko review karegi. Dhanyawad.
            </p>
            <button
              onClick={onClose}
              className="mt-4 px-4 py-2 text-sm rounded-lg bg-primary text-primary-foreground font-medium"
            >
              Close
            </button>
          </>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            <div className="font-semibold">Kya match nahi karta?</div>
            <textarea
              required
              minLength={5}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={4}
              placeholder="Batayein kya alag tha jo aapko site pe dikha tha..."
              className="w-full px-3 py-2 rounded-lg bg-background border border-input text-sm"
            />
            {err && <div className="text-xs text-destructive">{err}</div>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-2 text-sm rounded-lg border border-border"
              >
                Cancel
              </button>
              <button
                disabled={busy}
                className="px-4 py-2 text-sm rounded-lg bg-primary text-primary-foreground font-medium disabled:opacity-60"
              >
                {busy ? "Sending…" : "Submit report"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function ReviewsSection({
  roomId,
  doListReviews,
}: {
  roomId: string;
  doListReviews: ReturnType<typeof useServerFn<typeof listRoomReviews>>;

}) {
  const [reviews, setReviews] = useState<
    {
      id: string;
      rating: number;
      body: string | null;
      matched_expectations: boolean | null;
      created_at: string;
    }[]
  >([]);
  const [matchedPct, setMatchedPct] = useState<number | null>(null);
  const load = async () => {
    const res = await doListReviews({ data: { room_id: roomId } });
    setReviews(res.reviews);
    setMatchedPct(res.matchedPct);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId]);

  return (
    <section>
      <div className="flex items-center justify-between mb-2">
        <h2 className="font-semibold">
          Reviews{" "}
          {matchedPct != null && (
            <span className="text-xs font-normal text-muted-foreground">
              · {matchedPct}% tenants say it matched what they saw online
            </span>
          )}
        </h2>
      </div>
      {reviews.length === 0 ? (
        <p className="text-xs text-muted-foreground">No reviews yet. Current tenants can review this room from their tenant portal.</p>
      ) : (
        <div className="space-y-2">
          {reviews.map((rv) => (
            <div key={rv.id} className="rounded-xl border border-border bg-card p-3">
              <div className="flex items-center gap-2">
                <div className="flex gap-0.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star
                      key={n}
                      className={`size-3 ${n <= rv.rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground"}`}
                    />
                  ))}
                </div>
                {rv.matched_expectations != null && (
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded ${rv.matched_expectations ? "bg-emerald-500/10 text-emerald-600" : "bg-destructive/10 text-destructive"}`}
                  >
                    {rv.matched_expectations ? "Matched online listing" : "Did not match"}
                  </span>
                )}
              </div>
              {rv.body && <p className="text-xs text-muted-foreground mt-1">{rv.body}</p>}
              <time dateTime={rv.created_at} className="mt-1 block text-xs text-muted-foreground">{new Date(rv.created_at).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",year:"numeric"})}</time>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function BookModal({
  roomId,
  propertyId,
  rent,
  deposit,
  roomProfile,
  onClose,
  onDone,
}: {
  roomId: string;
  propertyId: string | null;
  rent: number;
  deposit: number | null;
  roomProfile?: string | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const create = useServerFn(createBooking);
  const fetchOffer = useServerFn(getRoomOffer);
  const fetchTerms = useServerFn(getPublicTerms);
  // Public offer rules only (never the landlord's floor).
  const [offerInfo, setOfferInfo] = useState<{
    enabled: boolean;
    min_allowed: number | null;
  } | null>(null);
  const [offerText, setOfferText] = useState("");
  const [termsInfo, setTermsInfo] = useState<{
    terms: Terms | null;
    version: number | null;
  } | null>(null);
  const [gate, setGate] = useState<GateValue>({
    acknowledgements: {},
    listened: false,
    complete: false,
  });
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    fetchOffer({ data: { room_id: roomId } })
      .then((o) => setOfferInfo({ enabled: o.enabled, min_allowed: o.min_allowed }))
      .catch(() => setOfferInfo({ enabled: false, min_allowed: null }));
  }, [roomId, fetchOffer]);

  useEffect(() => {
    if (!propertyId) {
      setTermsInfo({ terms: null, version: null });
      return;
    }
    fetchTerms({ data: { propertyId } })
      .then((t) => setTermsInfo({ terms: t.terms, version: t.version }))
      .catch(() => setTermsInfo({ terms: null, version: null }));
  }, [propertyId, fetchTerms]);

  useEffect(() => {
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user?.email) setEmail(user.email);
      const { data: p } = await supabase
        .from("tenant_contacts")
        .select("full_name, mobile")
        .eq("id", user?.id ?? "")
        .maybeSingle();
      if (p?.full_name) setName(p.full_name);
      if (p?.mobile) setMobile(p.mobile);
    })();
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (termsInfo?.terms && !gate.complete) {
      setErr("Please read the terms and tick every box to continue.");
      return;
    }
    const offered =
      offerInfo?.enabled && offerText.trim() ? Number(offerText.replace(/[, ₹]/g, "")) : null;
    if (offered !== null) {
      if (!Number.isFinite(offered) || offered <= 0) return setErr("Offer amount sahi likhein.");
      if (offered >= rent)
        return setErr(
          "Offer rent se kam hona chahiye. Poore rent par seedha request bhejein (offer khali chhodein).",
        );
      if (offerInfo?.min_allowed && offered < offerInfo.min_allowed)
        return setErr(
          `Offer kam se kam ₹${offerInfo.min_allowed.toLocaleString("en-IN")} hona chahiye.`,
        );
    }
    setBusy(true);
    setErr(null);
    try {
      await create({
        data: {
          ...(offered !== null ? { offered_rent: offered } : {}),
          acknowledgements: termsInfo?.terms
            ? (gate.acknowledgements as Record<string, boolean>)
            : undefined,
          listened: gate.listened,
          room_id: roomId,
          tenant_name: name,
          tenant_mobile: mobile,
          tenant_email: email || null,
          message,
        },
      });
      onDone();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 grid place-items-center p-4">
      <form
        onSubmit={submit}
        className="bg-card border border-border rounded-2xl w-full max-w-md max-h-[92vh] overflow-y-auto shadow-elevated p-6 space-y-3"
      >
        <div>
          <div className="font-semibold">Booking request</div>
          <div className="text-xs text-muted-foreground">
            Landlord ko aapki details bhejenge. Approve hone ke baad rent bill generate hoga.
          </div>
        </div>
        <label className="block">
          <span className="text-xs font-medium text-muted-foreground">Full name</span>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full px-3 py-2 rounded-lg bg-background border border-input"
          />
        </label>
        <label className="block">
          <span className="text-xs font-medium text-muted-foreground">Mobile number *</span>
          <input
            required
            value={mobile}
            onChange={(e) => setMobile(e.target.value)}
            placeholder="10-digit"
            inputMode="numeric"
            className="mt-1 w-full px-3 py-2 rounded-lg bg-background border border-input"
          />
        </label>
        <label className="block">
          <span className="text-xs font-medium text-muted-foreground">Email</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full px-3 py-2 rounded-lg bg-background border border-input"
          />
        </label>
        <label className="block">
          <span className="text-xs font-medium text-muted-foreground">Message (optional)</span>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={3}
            className="mt-1 w-full px-3 py-2 rounded-lg bg-background border border-input"
          />
        </label>
        {offerInfo?.enabled && (
          <label className="block rounded-lg border border-border bg-muted/30 p-3">
            <span className="text-xs font-medium text-muted-foreground">
              Apna offer (optional) — listed rent ₹{rent.toLocaleString("en-IN")}
            </span>
            <input
              value={offerText}
              onChange={(e) => setOfferText(e.target.value)}
              inputMode="numeric"
              placeholder="Monthly rent jo aap dena chahte hain"
              className="mt-1 w-full px-3 py-2 rounded-lg bg-background border border-input"
            />
            <span className="mt-1 block text-[11px] text-muted-foreground">
              Landlord approve, deny ya counter karega. Kam se kam ₹
              {(offerInfo.min_allowed ?? 0).toLocaleString("en-IN")}. Ek room par 7 din mein max 2
              offers. Khali chhodein to listed rent par request jayegi.
            </span>
          </label>
        )}
        {termsInfo === null && (
          <div className="text-xs text-muted-foreground">Loading rental terms…</div>
        )}
        {termsInfo?.terms && termsInfo.version != null && (
          <TermsGate
            terms={termsInfo.terms}
            version={termsInfo.version}
            rent={rent}
            deposit={deposit}
            roomProfile={roomProfile}
            onChange={setGate}
          />
        )}
        {termsInfo && !termsInfo.terms && (
          <div className="text-xs text-muted-foreground rounded-lg bg-muted/50 p-2">
            This landlord hasn't published structured rental terms yet. Ask them about rent
            increases, notice period and house rules before paying.
          </div>
        )}
        {err && (
          <div role="alert" className="text-xs text-destructive">
            {err}
          </div>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 text-sm rounded-lg border border-border"
          >
            Cancel
          </button>
          <button
            disabled={busy || termsInfo === null || (!!termsInfo.terms && !gate.complete)}
            className="px-4 py-2 text-sm rounded-lg bg-primary text-primary-foreground font-medium disabled:opacity-60"
          >
            {busy ? "Sending…" : "Accept terms & send request"}
          </button>
        </div>
      </form>
    </div>
  );
}
