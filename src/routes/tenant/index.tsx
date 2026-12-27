import { WhatsAppLinkCard } from "@/components/WhatsAppLinkCard";
import { BrandWordmark } from "@/components/BrandWordmark";
import { usePortalMembership } from "@/lib/use-portal-membership";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getMyTenants } from "@/lib/tenant.functions";
import { TenantShell } from "@/components/TenantShell";
import { Loader2, HomeIcon, ArrowRight, Building2 } from "lucide-react";

export const Route = createFileRoute("/tenant/")({ component: TenantHome });

function TenantHome() {
  const [userId, setUserId] = useState<string | null>();
  const membership = usePortalMembership("tenant", userId);
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);
  if (userId === null) return <SignedOut />;
  if (userId && membership.isSuccess && !membership.data && !membership.isFetching)
    return (
      <main className="mx-auto max-w-md space-y-4 p-8">
        <h1 className="text-3xl">Tenant workspace</h1>
        <p>You can keep your current email and manage your stay separately.</p>
        <Link
          to="/tenant/login"
          className="inline-block rounded-xl bg-primary px-5 py-3 text-primary-foreground"
        >
          Set up Tenant
        </Link>
      </main>
    );
  if (membership.isError)
    return (
      <div role="alert" className="p-6">
        Could not open your tenant portal.{" "}
        <button className="underline" onClick={() => void membership.refetch()}>
          Try again
        </button>
      </div>
    );
  if (!userId || !membership.isSuccess || !membership.data)
    return (
      <div className="min-h-screen grid place-items-center">
        <Loader2 className="size-6 animate-spin" />
      </div>
    );
  return <ChooseTenant key={userId} userId={userId} />;
}

function SignedOut() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/60 backdrop-blur sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between">
          <Link to="/tenant" className="flex items-center gap-2">
            <BrandWordmark role="Tenant" />
          </Link>
          <Link
            to="/tenant/login"
            className="text-sm px-3 py-1.5 rounded-md bg-primary text-primary-foreground"
          >
            Sign in
          </Link>
        </div>
      </header>
      <section className="max-w-3xl mx-auto px-4 pt-16 pb-10 text-center">
        <h1 className="text-3xl md:text-4xl font-semibold tracking-tight">
          Your <em className="text-primary">tenant portal.</em>
        </h1>
        <p className="mt-3 text-sm md:text-base text-muted-foreground">
          Use the email you shared with your landlord to check rent, meter readings, maintenance
          requests and documents.
        </p>
        <Link
          to="/tenant/login"
          className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-medium hover:opacity-90"
        >
          Sign in <ArrowRight className="size-4" />
        </Link>
      </section>
    </div>
  );
}

function ChooseTenant({ userId }: { userId: string }) {
  const fetchMine = useServerFn(getMyTenants);
  const { data, isLoading, error } = useQuery({
    queryKey: ["my-tenants", userId],
    queryFn: () => fetchMine(),
  });
  const nav = useNavigate();

  useEffect(() => {
    if (data?.tenants?.length === 1 && (data?.pendingBookings?.length ?? 0) === 0) {
      nav({ to: "/tenant/$tenantId", params: { tenantId: data.tenants[0].id } });
    }
  }, [data, nav]);

  const pendings = data?.pendingBookings ?? [];
  const tenants = data?.tenants ?? [];

  return (
    <TenantShell>
      <div>
        <section className="portal-hero">
          <div className="portal-tag">Tenant portal</div>
          <h1>
            Your rental, <em>in one place.</em>
          </h1>
          <div className="portal-actions">
            <Link to="/myr/browse" className="portal-link">
              Explore rooms <ArrowRight className="size-4" />
            </Link>
            <Link to="/myr/bookings" className="portal-link">
              My booking requests
            </Link>
          </div>
        </section>
        {isLoading ? (
          <div className="mt-10 grid place-items-center">
            <Loader2 className="size-6 animate-spin text-muted-foreground" />
          </div>
        ) : error ? (
          <div className="mt-6 text-sm text-destructive">{(error as Error).message}</div>
        ) : (
          <div className="mt-6 space-y-4">
            {tenants.length > 0 && (
              <section>
                <h2 className="text-sm font-medium text-muted-foreground mb-2">Active tenancies</h2>
                <div className="space-y-2">
                  {tenants.map((t) => (
                    <Link
                      key={t.id}
                      to="/tenant/$tenantId"
                      params={{ tenantId: t.id }}
                      className="block rounded-2xl bg-card border border-border p-4 hover:bg-accent/50"
                    >
                      <div className="flex items-center gap-3">
                        <div className="size-10 rounded-xl bg-primary/10 text-primary grid place-items-center">
                          <Building2 className="size-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="font-medium truncate">
                            {t.rooms?.properties?.name ?? "Property"} · Room {t.rooms?.room_number}
                          </div>
                          <div className="text-xs text-muted-foreground truncate">
                            {t.tenant_code ?? ""}
                          </div>
                        </div>
                        <ArrowRight className="size-4 text-muted-foreground" />
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {pendings.length > 0 && (
              <section>
                <h2 className="text-sm font-medium text-muted-foreground mb-2">Booking requests</h2>
                <div className="space-y-2">
                  {pendings.map((b) => (
                    <div key={b.id} className="rounded-2xl bg-card border border-border p-4">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="font-medium">
                            {b.rooms?.properties?.name} · Room {b.rooms?.room_number}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            ₹{b.rooms?.rent_amount}/mo ·{" "}
                            {b.rooms?.properties?.myr_city || b.rooms?.properties?.city}
                          </div>
                        </div>
                        <span
                          className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${b.status === "rejected" ? "bg-destructive/15 text-destructive" : "bg-accent text-accent-foreground"}`}
                        >
                          {b.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <Link
              to="/myr/roommates"
              className="block rounded-2xl bg-card border border-border p-4 hover:bg-accent/50"
            >
              <div className="font-medium">Find a roommate</div>
              <div className="text-xs text-muted-foreground">
                Find compatible roommates and connect by chat or video call.
              </div>
            </Link>

            {tenants.length === 0 && pendings.length === 0 && (
              <div className="rounded-2xl border border-dashed border-border p-6 text-sm text-muted-foreground">
                Already live in a room your landlord added? Verify the same email and phone in your
                profile. Your room appears here after your landlord confirms. You can also{" "}
                <Link to="/myr/browse" className="text-primary underline">
                  browse rooms
                </Link>{" "}
                to send a booking request.
              </div>
            )}
            <WhatsAppLinkCard role="tenant" />
          </div>
        )}
      </div>
    </TenantShell>
  );
}
