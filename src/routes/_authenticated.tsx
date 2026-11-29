import { seo } from "@/lib/seo";
import { createFileRoute, Outlet, useNavigate, useLocation } from "@tanstack/react-router";
import { useEffect, useState } from "react";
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
  const [state, setState] = useState<"loading" | "ready">("loading");

  useEffect(() => {
    let cancelled = false;

    const check = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        nav({ to: "/landlord/login" });
        return;
      }

      const [{ data: profile }, { data: props }] = await Promise.all([
        supabase
          .from("profiles")
          .select("full_name, phone, primary_role")
          .eq("id", session.user.id)
          .maybeSingle(),
        supabase.from("properties").select("id").limit(1),
      ]);

      if (cancelled) return;

      // Role guard — this subtree is landlord-only
      const role = profile?.primary_role ?? null;
      if (role === "tenant") {
        nav({ to: "/tenant" });
        return;
      }
      if (role === null) {
        // Claim landlord role for legacy user
        try {
          await supabase.rpc("claim_primary_role", { _role: "landlord" });
        } catch {
          /* ignore */
        }
      }

      const onboarded = !!profile?.full_name && !!profile?.phone && (props?.length ?? 0) > 0;
      if (!onboarded && pathname !== "/onboarding") {
        nav({ to: "/onboarding" });
      }
      setState("ready");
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
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_e, s) => {
      if (!s) nav({ to: "/landlord/login" });
    });
    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, [nav, pathname]);

  if (state === "loading") {
    return (
      <div className="min-h-screen grid place-items-center bg-background">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  return <EntitlementGate pathname={pathname} />;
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
