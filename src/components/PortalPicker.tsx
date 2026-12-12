import { Link } from "@tanstack/react-router";

export function PortalPicker({ signup = false }: { signup?: boolean }) {
  return (
    <main className="min-h-screen grid place-items-center bg-background px-4 py-10">
      <section className="w-full max-w-lg">
        <Link to="/" className="text-sm text-primary">← RentalOS home</Link>
        <h1 className="mt-6 text-3xl font-semibold">Choose your portal</h1>
        <p className="mt-2 text-muted-foreground">Use the same account for both. You can switch portals anytime.</p>
        <div className="mt-6 grid gap-3">
          {([
            ["/tenant/login", "/brand/rentalos.webp", "Tenant", "Find a room or manage your stay."],
            ["/landlord/login", "/brand/partner.webp", "Landlord", "List your property and manage rent."],
          ] as const).map(([to, logo, label, description]) => (
            <Link key={to} to={to} search={signup ? { mode: "signup" } : {}}
              className="flex items-center gap-4 rounded-2xl border bg-card p-4 hover:border-primary focus-visible:ring-2">
              <img src={logo} alt="" width="56" height="56" className="size-14 rounded-xl object-contain" />
              <div className="flex-1"><div className="text-lg font-semibold">{label}</div><p className="text-sm text-muted-foreground">{description}</p></div>
              <span aria-hidden="true">→</span>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
