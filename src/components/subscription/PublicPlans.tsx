import { usePeriod } from "@/season27/web";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { getPublicPlans } from "@/lib/subscription.functions";
import { PlanComparison } from "./PlanComparison";
import type { EntRow, FeatureRow, PlanRow } from "./plan-view";

/** Public pricing grid, rendered from the same database matrix the app enforces. */
import { planLines } from "./plan-view";
export function PublicPlans({ editorial = false }: { editorial?: boolean } = {}) {
  const { regional } = usePeriod();
  const fetchPlans = useServerFn(getPublicPlans);
  const q = useQuery({
    queryKey: ["public-plans"],
    queryFn: () => fetchPlans(),
    staleTime: 60_000,
    retry: 1,
  });
  if (q.isLoading)
    return (
      <div className="py-10 grid place-items-center">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  if (q.isError || !q.data) {
    return (
      <p className="text-sm text-muted-foreground text-center py-8">
        Plans couldn't be loaded right now.{" "}
        <button className="underline" onClick={() => q.refetch()}>
          Try again
        </button>
      </p>
    );
  }
  if (editorial) {
    const features = q.data.features as FeatureRow[];
    const plans = (q.data.plans as PlanRow[]).map((p) => ({
      ...p,
      lines: planLines(p, features, q.data.entitlements as EntRow[]),
    }));
    return (
      <>
        <div className="trio plans">
          {plans.map((p) => {
            const free = Number(p.price_inr) === 0;
            const properties = p.lines.find((l) => l.key === "max_properties")?.text;
            const rooms = p.lines.find((l) => l.key === "max_rooms")?.text;
            return (
              <article data-ros={regional?"price":undefined} className={"plan" + (p.code === "RENTDESK" ? " primary" : "")} key={p.id}>
                <h3>{p.name}</h3>
                <p className="price">
                  ₹{Number(p.price_inr).toLocaleString("en-IN")}
                  {!free && (
                    <small>
                      {" "}
                      / {p.billing_months > 1 ? p.billing_months + " months" : "month"}
                    </small>
                  )}
                </p>
                <strong>
                  {properties} {properties === "1" ? "property" : "properties"} · {rooms}{" "}
                  {rooms === "1" ? "room" : "rooms"}
                </strong>
                <ul>
                  {p.lines
                    .filter((l) => l.text === "Included")
                    .slice(0, 3)
                    .map((l) => (
                      <li key={l.key}>{l.label}</li>
                    ))}
                </ul>
                <a
                  className={p.code === "RENTDESK" ? "cta" : "outline"}
                  href={free ? "/landlord/login" : "/pricing"}
                >
                  {free ? "Start free" : "Explore " + p.name}
                </a>
              </article>
            );
          })}
        </div>
        <div className="priceline">
          <p>Review the features and billing period before subscribing.</p>
          <a href="/pricing" className="text">
            Compare all plans
          </a>
        </div>
        <details className="compare">
          <summary>
            Compare features here
            <svg>
              <use href="#plus" />
            </svg>
          </summary>
          <table>
            <thead>
              <tr>
                <th>Feature</th>
                {plans.map((p) => (
                  <th key={p.id}>{p.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {features.map((f, i) => (
                <tr key={f.feature_key}>
                  <th scope="row">{f.label}</th>
                  {plans.map((p) => (
                    <td key={p.id}>{p.lines[i]?.text}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </>
    );
  }
  return (
    <PlanComparison
      plans={q.data.plans as PlanRow[]}
      features={q.data.features as FeatureRow[]}
      entitlements={q.data.entitlements as EntRow[]}
      action={(plan) => (
        <Link
          to="/landlord/login"
          className={`w-full inline-flex items-center justify-center px-4 py-2.5 rounded-xl text-sm font-medium ${plan.code === "RENTDESK" ? "bg-primary text-primary-foreground hover:opacity-90" : "border border-border hover:bg-accent"}`}
        >
          {plan.code === "FREE" ? "Start free" : "Sign in to upgrade"}
        </Link>
      )}
    />
  );
}
