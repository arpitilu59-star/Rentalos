import { Link } from "@tanstack/react-router";

export function RentalScene({ kind }: { kind: "discover" | "bills" | "care" }) {
  const src = { discover: "room-visit", bills: "rent-ledger", care: "move-in" }[kind];
  return (
    <img
      src={`/guide/${src}.webp`}
      loading="lazy"
      width={960}
      height={640}
      alt=""
      className="size-full object-cover"
    />
  );
}

export function RentalStories() {
  return (
    <section aria-labelledby="rental-stories" className="mx-auto max-w-6xl px-4 py-12">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[.18em] text-primary">
            A little less hassle. A lot more home.
          </p>
          <h2
            id="rental-stories"
            className="mt-3 text-3xl font-semibold tracking-tight md:text-4xl"
          >
            Make room for the good stuff.
          </h2>
        </div>
        <Link
          to="/how-it-works"
          className="text-sm font-semibold text-primary underline underline-offset-4"
        >
          See how it works →
        </Link>
      </div>
      <div className="grid gap-6 md:grid-cols-3">
        {(
          [
            [
              "discover",
              "Find a place that feels right.",
              "Explore real room photos, videos and clear rental details.",
              "/myr/browse",
              "Find your room",
            ],
            [
              "bills",
              "Know what every rupee is for.",
              "Rent, utilities and your own additional charges, clearly separated.",
              "/for-landlords",
              "Explore landlord tools",
            ],
            [
              "care",
              "A better stay, together.",
              "Keep requests, maintenance and the everyday details in one place.",
              "/how-it-works",
              "Meet your rental companion",
            ],
          ] as const
        ).map(([kind, title, body, to, action]) => (
          <article
            key={kind}
            className="overflow-hidden rounded-3xl border border-border bg-card transition-shadow hover:shadow-lg"
          >
            <div className="aspect-[8/5]">
              <RentalScene kind={kind} />
            </div>
            <div className="p-6">
              <h3 className="text-xl font-semibold leading-snug">{title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{body}</p>
              <Link
                to={to}
                className="mt-5 inline-flex min-h-11 items-center text-sm font-semibold text-primary"
              >
                {action} →
              </Link>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
