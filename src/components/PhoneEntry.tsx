import { ReverseLogin } from "./ReverseLogin";
import { PortalShell } from "./PortalShell";
import { useEffect, useState } from "react";

import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { claimRole } from "@/lib/account.functions";

export function PhoneEntry({
  role,
  initialSignup,
}: {
  role: "tenant" | "landlord";
  initialSignup: boolean;
}) {
  const [returning, setReturning] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const claim = useServerFn(claimRole);
  function goNext() {
    const redirect = new URLSearchParams(location.search).get("redirect");
    const dest = redirect ? new URL(redirect, location.origin) : null;
    location.assign(
      role === "landlord" ? "/rentdesk" : dest?.origin === location.origin ? dest.href : "/tenant",
    );
  }
  async function finish() {
    await claim({ data: { role } });
    goNext();
  }
  useEffect(() => {
    let live = true;
    void supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (live && data.session) setReturning(data.session.user.email || "your signed-in account");
      })
      .catch(() => {
        if (live) setError("Could not open this account. Please sign in again.");
      });
    return () => {
      live = false;
    };
  }, []); // Initial session also handles a returning verification or OAuth link.
  if (returning)
    return (
      <PortalShell role={role}>
        <section className="grid gap-4 rounded-3xl border bg-card p-6">
          <h1 className="text-3xl">{role === "tenant" ? "Tenant" : "Landlord"} workspace</h1>
          <p className="break-words">{returning}</p>
          <p>
            Use one sign-in with separate tenant and landlord dashboards. Continuing opens or
            creates your {role} workspace.
          </p>
          {error && <p role="alert">{error}</p>}
          <button
            className="rounded-xl bg-primary p-3 text-primary-foreground"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await finish();
              } catch {
                setError("Could not open this workspace. Try again.");
              } finally {
                setBusy(false);
              }
            }}
          >
            Continue as {role}
          </button>
          <button
            disabled={busy}
            onClick={async () => {
              const { error } = await supabase.auth.signOut({ scope: "local" });
              if (error) setError("Could not sign out.");
              else location.reload();
            }}
          >
            Use another account
          </button>
        </section>
      </PortalShell>
    );
  return <ReverseLogin role={role} finish={finish} initialSignup={initialSignup} />;
}
