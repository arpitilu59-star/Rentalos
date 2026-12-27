import { usePortalMembership } from "@/lib/use-portal-membership";
import { seo } from "@/lib/seo";
import { createFileRoute, Outlet, useNavigate, useLocation } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { LandlordOwner } from "@/lib/landlord-owner";
import { supabase } from "@/integrations/supabase/client";
import { Loader2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useEntitlements } from "@/lib/subscription/use-entitlements";
import { featureForPath } from "@/lib/subscription/keys";
import { UpgradePrompt } from "@/components/subscription/UpgradePrompt";
import { SubscriptionBanner } from "@/components/subscription/SubscriptionBanner";
import { trackProductEvent } from "@/lib/product.functions";

export const Route = createFileRoute("/_authenticated")({
  component: AuthLayout,
  head: () =>
    seo({
      title: "Landlord dashboard",
      description: "",
      noindex: true,
    }),
});

function AuthLayout() {
  const nav = useNavigate();
  const { pathname } = useLocation();
  const cache = useQueryClient();
  const [ownerId, setOwnerId] = useState<string | null>();
  const membership = usePortalMembership("landlord", ownerId);
  const previousOwner = useRef<string | null | undefined>(undefined);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [readyOwner, setReadyOwner] = useState<string | null>(null);

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const id = session?.user.id ?? null;
      if (id === previousOwner.current) return;
      if (previousOwner.current !== undefined) cache.clear();
      previousOwner.current = id;
      setReadyOwner(null);
      setLoadFailed(false);
      setOwnerId(id);
    });
    return () => subscription.unsubscribe();
  }, [cache]);

  useEffect(() => {
    let cancelled = false;

    const check = async () => {
      if (ownerId === undefined) return;
      if (!ownerId) {
        nav({ to: "/landlord/login" });
        return;
      }

      if (!membership.isSuccess || (!membership.data && membership.isFetching)) return;
      if (!membership.data) {
        nav({ to: "/landlord/login", replace: true });
        return;
      }
      const [profileResult, propertiesResult] = await Promise.all([
        supabase.from("profiles").select("full_name, phone").eq("id", ownerId).maybeSingle(),
        supabase.from("properties").select("id").eq("owner_id", ownerId).limit(1),
      ]);

      if (cancelled || previousOwner.current !== ownerId) return;

      if (profileResult.error || propertiesResult.error) {
        setLoadFailed(true);
        return;
      }
      const profile = profileResult.data;
      const props = propertiesResult.data;
      const onboarded = !!profile?.full_name && !!profile?.phone && (props?.length ?? 0) > 0;
      if (cancelled || previousOwner.current !== ownerId) return;
      if (!onboarded && pathname !== "/onboarding") {
        nav({ to: "/onboarding" });
      }
      setReadyOwner(ownerId);
      // Product analytics: one app_open per browser session; never blocks the UI.
      try {
        if (!sessionStorage.getItem("rentalos_open_tracked")) {
          sessionStorage.setItem("rentalos_open_tracked", "1");
          void trackProductEvent({ data: { event: "app_open" } }).catch(() => {});
        }
      } catch {
        /* storage unavailable */
      }
    };

    check();
    return () => {
      cancelled = true;
    };
  }, [
    nav,
    pathname,
    ownerId,
    attempt,
    membership.data,
    membership.isSuccess,
    membership.isFetching,
  ]);

  if (ownerId && (membership.isError || loadFailed))
    return (
      <div role="alert" className="p-6">
        Could not open your landlord dashboard.{" "}
        <button
          className="underline"
          onClick={() => {
            if (membership.isError) void membership.refetch();
            setLoadFailed(false);
            setAttempt((n) => n + 1);
          }}
        >
          Try again
        </button>
      </div>
    );
  if (!ownerId || readyOwner !== ownerId || !membership.isSuccess || !membership.data) {
    return (
      <div className="min-h-screen grid place-items-center bg-background">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  return <OwnerDashboard key={ownerId} ownerId={ownerId} pathname={pathname} />;
}

function OwnerDashboard({ ownerId, pathname }: { ownerId: string; pathname: string }) {
  const parent = useQueryClient();
  const [cache] = useState(() => new QueryClient({ defaultOptions: parent.getDefaultOptions() }));
  useEffect(() => () => cache.clear(), [cache]);
  return (
    <LandlordOwner.Provider value={ownerId}>
      <QueryClientProvider client={cache}>
        <EntitlementGate pathname={pathname} />
      </QueryClientProvider>
    </LandlordOwner.Provider>
  );
}

/**
 * UX gate only. Real enforcement is in server functions and database triggers,
 * so bypassing this component never grants access.
 * - feature missing + landlord has RentalOS Partner data -> still open, READ-ONLY (DB blocks writes)
 * - feature missing + no data                     -> upgrade prompt
 */
function EntitlementGate({ pathname }: { pathname: string }) {
  const { ent, isLoading } = useEntitlements();
  const feature = featureForPath(pathname);
  if (isLoading && feature) {
    return (
      <div className="min-h-screen grid place-items-center bg-background">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  const allowed = !feature || !ent || ent.features[feature] === true;
  const readOnly = !allowed && feature === "rentdesk_core" && ent?.has_rentdesk_data === true;
  return (
    <>
      {ent && <SubscriptionBanner ent={ent} />}
      {allowed || readOnly ? (
        <Outlet />
      ) : (
        <AppShell>
          <UpgradePrompt feature={feature!} />
        </AppShell>
      )}
    </>
  );
}
