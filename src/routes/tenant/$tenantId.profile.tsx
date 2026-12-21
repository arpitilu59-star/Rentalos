import { WhatsAppLinkCard } from "@/components/WhatsAppLinkCard";
import { TenantContact } from "@/components/TenantContact";
import { Link, createFileRoute, useParams } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getTenantDashboard } from "@/lib/tenant.functions";
import { TenantShell } from "@/components/TenantShell";
import { AccountSettings } from "@/components/AccountSettings";
import { Loader2, UserCircle } from "lucide-react";

export const Route = createFileRoute("/tenant/$tenantId/profile")({ component: Page });

function Page() {
  const { tenantId } = useParams({ from: "/tenant/$tenantId/profile" });
  const fetch = useServerFn(getTenantDashboard);
  const { data, isLoading } = useQuery({ queryKey: ["tenant-dash", tenantId], queryFn: () => fetch({ data: { tenant_id: tenantId } }) });
  const t = data?.tenant;

  return (
    <TenantShell>
      <div className="flex items-center gap-2 mb-4"><UserCircle className="size-5" /><h1 className="text-2xl font-semibold tracking-tight">My Profile</h1></div>
      <div className="portal-profile">
        <div className="grid gap-5">
        <TenantContact />
      {isLoading ? <div className="py-20 grid place-items-center"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
      : !t ? null : (
        <div className="rounded-2xl bg-card border border-border p-5 max-w-xl space-y-2 text-sm">
          <h2>Tenancy record</h2>
          <Row label="Name" value={t.name} />
          <Row label="Phone" value={t.phone} />
          <Row label="Email" value={t.email ?? "—"} />
          <Row label="Move-in" value={new Date(t.move_in_date).toLocaleDateString("en-IN")} />
          <Row label="Persons" value={t.persons} />
          <div className="mt-3 text-xs text-muted-foreground">Contact your landlord to change your tenancy record.</div>
        </div>
      )}
      </div>
      <div className="grid gap-5">
        <nav className="my-3 flex flex-wrap gap-4 text-sm text-primary underline">
          <Link to="/tenant/$tenantId/documents" params={{tenantId}}>Verify identity with a document</Link>
          <Link to="/myr/bookings">My booking requests</Link>
        </nav>
        <WhatsAppLinkCard role="tenant" />
        <AccountSettings onSignedOutTo="/tenant/login" />
      </div>
      </div>
    </TenantShell>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="flex justify-between gap-3 border-b border-border last:border-0 pb-2 last:pb-0"><span className="text-muted-foreground">{label}</span><span className="font-medium">{value}</span></div>;
}
