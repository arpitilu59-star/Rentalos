import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { SiteNavbar } from "@/components/SiteNavbar";
export const Route = createFileRoute("/digilocker")({
  component: Verification,
  head: () => ({
    meta: [{ title: "DigiLocker verification · RentalOS" }, { name: "robots", content: "noindex" }],
  }),
});
type Status = {
  available: boolean;
  label: string;
  verification: { verified_at: string; document_label: string } | null;
};
async function call<T>(action: string, data: Record<string, unknown> = {}): Promise<T> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw new Error("Sign in to your RentalOS account before verifying a document.");
  const r = await fetch("/api/app/digilocker/" + action, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + session.access_token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
  const json = await r.json();
  if (!r.ok) throw new Error(json.error ?? "Verification is temporarily unavailable.");
  return json;
}
function Verification() {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const ran = useRef(false);
  const storage = "rentalos_digilocker_state";
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    async function load() {
      const p = new URLSearchParams(location.hash.slice(1));
      if (p.has("state")) {
        history.replaceState(null, "", location.pathname);
        const expected = sessionStorage.getItem(storage);
        sessionStorage.removeItem(storage);
        if (!expected || p.get("state") !== expected || !p.get("code"))
          throw new Error("Verification stopped. Start again from your profile.");
        await call("finish", { state: expected, code: p.get("code") });
      }
      setStatus(await call<Status>("status"));
    }
    void load().catch(async (e) => {
      setNotice(e.message);
      try {
        setStatus(await call<Status>("status"));
      } catch {
        /* Sign-in prompt stays visible. */
      }
    });
  }, []);
  async function start() {
    setBusy(true);
    setNotice("");
    try {
      const r = await call<{ url: string; state: string }>("start", { client: "web" });
      sessionStorage.setItem(storage, r.state);
      location.assign(r.url);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Please try again.");
      setBusy(false);
    }
  }
  return (
    <>
      <SiteNavbar />
      <main className="mx-auto max-w-lg px-5 py-16">
        <h1 className="text-3xl font-semibold">DigiLocker verification</h1>
        {status?.verification ? (
          <p className="mt-5 rounded-xl bg-accent p-4">
            {status.verification.document_label} verified through DigiLocker.
          </p>
        ) : (
          status && (
            <>
              <p className="my-4 text-muted-foreground">
                {status.available
                  ? `With your consent, RentalOS checks your issued ${status.label}. We save the document type and verification date.`
                  : "DigiLocker verification will open after RentalOS receives requester approval."}
              </p>
              <button
                disabled={!status.available || busy}
                onClick={start}
                className="rounded-xl bg-primary px-5 py-3 text-primary-foreground disabled:opacity-50"
              >
                {busy ? "Opening…" : "Continue to DigiLocker"}
              </button>
            </>
          )
        )}
        {notice && (
          <p role="status" className="mt-4">
            {notice}
          </p>
        )}
        {!status && notice && (
          <Link to="/tenant/login" className="mt-4 inline-block text-primary">
            Sign in
          </Link>
        )}
      </main>
    </>
  );
}
