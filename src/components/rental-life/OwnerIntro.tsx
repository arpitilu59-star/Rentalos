import { pgOnboarding } from "@/lib/pg-owner";
import "./owners.css";

export function OwnerIntro() {
  return (
    <section className="wrap pg-intro" aria-labelledby="owner-title">
      <div>
        <a className="pg-kicker" href="/for-landlords">
          FOR PG OWNERS & LANDLORDS ↗
        </a>
        <h2 id="owner-title">
          Know which beds are <em>free.</em>
        </h2>
        <p>
          Show available beds, take enquiries and keep each tenant’s rent separate. See the cost of
          an empty bed with the{" "}
          <a className="pg-link" href="/for-landlords#calculator">
            vacancy calculator
          </a>
          .
        </p>
        <div className="pg-actions">
          <a className="pg-primary" href="/for-landlords#demo">
            Try Demo Without Registration
          </a>
          <a className="pg-secondary" href="/for-landlords?lang=hi" lang="hi">
            हिंदी में देखें →
          </a>
        </div>
      </div>
      <div className="pg-price">
        <span>FREE PLAN</span>
        <strong>
          ₹0 <small>/ month</small>
        </strong>
        <b>1 property · up to 10 rooms</b>
        <p>
          Basic owner tools included. Automatic reminders and meter scanning require a paid plan.
        </p>
        <a className="pg-link" href={pgOnboarding(false)} target="_blank" rel="noopener noreferrer">
          Get setup help on WhatsApp ↗
        </a>
      </div>
    </section>
  );
}
