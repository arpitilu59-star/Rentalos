import { PortalShell } from "./PortalShell";
import { Link } from "@tanstack/react-router";

export function PortalPicker({ signup = false }: { signup?: boolean }) {
  return (
    <PortalShell>
        <h1 className="text-3xl sm:text-4xl">Choose your portal</h1>
        <p className="mt-2 text-muted-foreground">Use the same account for both. You can switch portals anytime.</p>
        <div className="mt-6 grid gap-3">
          {([
            ["/tenant/login", "/brand/rentalos.webp", "Tenant", "Find a room or manage your stay."],
            ["/landlord/login", "/brand/partner.webp", "Landlord", "List your property and manage rent."],
          ] as const).map(([to, logo, label, description]) => (
            <Link key={to} to={to} search={signup ? { mode: "signup" } : {}}
              className="flex items-center gap-4 rounded-2xl border bg-card p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-primary focus-visible:ring-2">
              <img src={logo} alt="" width="56" height="56" className="size-14 rounded-xl object-contain" />
              <div className="flex-1"><div className="text-lg font-semibold">{label}</div><p className="text-sm text-muted-foreground">{description}</p></div>
              <span aria-hidden="true">→</span>
            </Link>
          ))}
        </div>
    </PortalShell>
  );
}
