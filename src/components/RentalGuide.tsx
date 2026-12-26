import { Link } from "@tanstack/react-router";
import { ArrowDown, ArrowRight, Check, Home, KeyRound, ReceiptText, Video } from "lucide-react";
import { SiteNavbar } from "./SiteNavbar";

const guides = {
  tenant: {
    title: "From room search to move-in.",
    description: "See the room, read the terms and send your request directly to the owner.",
    steps: [
      [
        "Find your room",
        "Choose a city and compare monthly rent, room size and availability.",
        Home,
      ],
      ["Look inside", "Watch the full room video and check the deposit and house rules.", Video],
      [
        "Request a booking",
        "Send a request or make an offer where the owner accepts offers. Check the agreed rent before confirming.",
        KeyRound,
      ],
    ],
    cta: "Browse rooms",
    to: "/myr/browse",
  },
  owner: {
    title: "From an empty room to rent day.",
    description:
      "Start with one room. Keep its listing, tenant requests and monthly bills together.",
    steps: [
      [
        "Add your room",
        "Open Rooms, choose the property and enter the room number, rent and capacity.",
        Home,
      ],
      [
        "Review your listing",
        "Add photos, a room video and rental terms. Check the preview before you submit.",
        Check,
      ],
      [
        "Manage the stay",
        "Review requests in Requests. After move-in, open Money to check charges and generate the tenant’s bill.",
        ReceiptText,
      ],
    ],
    cta: "Open landlord workspace",
    to: "/landlord/login",
  },
} as const;

export function RentalGuide({ owner = false }: { owner?: boolean }) {
  const guide = owner ? guides.owner : guides.tenant;
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteNavbar />
      <main id="main-content" className="mx-auto max-w-6xl px-5 pb-20 md:px-8">
        <nav
          aria-label="Choose a guide"
          className="mt-8 inline-flex rounded-full border border-border bg-card p-1 text-sm font-semibold"
        >
          <Link
            to="/how-it-works"
            aria-current={!owner ? "page" : undefined}
            className={`rounded-full px-5 py-3 ${!owner ? "bg-primary text-primary-foreground" : ""}`}
          >
            For tenants
          </Link>
          <Link
            to="/for-landlords" search={{guide:1}}
            aria-current={owner ? "page" : undefined}
            className={`rounded-full px-5 py-3 ${owner ? "bg-primary text-primary-foreground" : ""}`}
          >
            For landlords
          </Link>
        </nav>
        <section className="grid items-center gap-8 py-9 md:grid-cols-[0.9fr_1.1fr] md:py-16">
          <div>
            <h1 className="max-w-xl text-balance text-5xl font-semibold tracking-tight md:text-7xl">
              {guide.title}
            </h1>
            <p className="mt-5 max-w-md text-lg leading-relaxed text-muted-foreground">
              {guide.description}
            </p>
            <Link
              to={guide.to}
              className="mt-6 inline-flex items-center gap-3 rounded-full bg-primary px-5 py-3 font-semibold text-primary-foreground"
            >
              {guide.cta}
              <ArrowRight size={17} />
            </Link>
          </div>
          <img
            src="/rental-life/home.webp"
            alt="A sunlit room with a wooden bed beside the window"
            className="w-full aspect-[1.5] object-cover rounded-[2rem]"
          />
        </section>
        <ol
          aria-label={owner ? "Steps for landlords" : "Steps for tenants"}
          className="grid gap-5 md:grid-cols-3"
        >
          {guide.steps.map(([title, body, Icon], i) => (
            <li key={title} className="relative rounded-3xl border border-border bg-card p-6">
              <div className="mb-5 overflow-hidden rounded-2xl">
                <div aria-hidden="true" className="aspect-[1.65] bg-no-repeat"
                  style={{backgroundImage: "url(/rental-life/stories.webp)",backgroundSize:"304% auto",backgroundPosition:["0 42%","50% 45%","100% 37%"][i]}} />
              </div>
              <Icon className="mb-3 text-primary" size={24} aria-hidden="true" />
              <h2 className="text-xl font-semibold">{title}</h2>
              <p className="mt-2 leading-relaxed text-muted-foreground">{body}</p>
              {i < guide.steps.length - 1 && (
                <span
                  aria-hidden="true"
                  className="absolute -bottom-4 right-5 rounded-full bg-[#ffdc72] p-1.5 text-[#46202d] md:-right-4 md:bottom-auto md:top-6"
                >
                  <ArrowRight size={15} className="hidden md:block motion-safe:animate-pulse" />
                  <ArrowDown size={15} className="md:hidden" />
                </span>
              )}
            </li>
          ))}
        </ol>
        <section className="mt-16">
          <h2 className="text-3xl font-semibold tracking-tight">Inside RentalOS</h2>
          <div className="mt-5 grid gap-6 sm:grid-cols-2">
            <figure className="min-w-0 overflow-hidden rounded-3xl border border-border bg-card p-4">
              <div className="flex h-80 min-h-0 min-w-0 items-center justify-center overflow-hidden rounded-2xl bg-muted p-4">
                <img
                  loading="lazy"
                  src={owner ? "/guide/owner-dashboard.webp" : "/guide/tenant-app.webp"}
                  alt={
                    owner
                      ? "RentalOS Partner dashboard with sample room activity and rent reminders"
                      : "RentalOS Android app welcome screen with language choices"
                  }
                  width="360"
                  height="720"
                  style={{ height: "100%", width: "100%", minHeight: 0, objectFit: "contain" }}
                  className="block"
                />
              </div>
              <figcaption className="mt-3 text-sm text-muted-foreground">
                {owner
                  ? "Landlord dashboard · example figures"
                  : "Tenant app · choose your language"}
              </figcaption>
            </figure>
            <figure className="min-w-0 overflow-hidden rounded-3xl border border-border bg-card p-4">
              <div className="flex h-80 min-h-0 min-w-0 items-center justify-center overflow-hidden rounded-2xl bg-muted p-4">
                <a
                  href="/guide/listing-review.webp"
                  className="flex h-full min-h-0 w-full items-center justify-center"
                  aria-label="View the website listing review screenshot at full size"
                >
                  <img
                    loading="lazy"
                    src="/guide/listing-review.webp"
                    alt="RentalOS website showing the final review of a sample room listing"
                    width="1280"
                    height="720"
                    style={{ height: "100%", width: "100%", objectFit: "contain" }}
                    className="block"
                  />
                </a>
              </div>
              <figcaption className="mt-3 text-sm text-muted-foreground">
                Website · review a sample listing before submission
              </figcaption>
            </figure>
          </div>
        </section>
      </main>
    </div>
  );
}
