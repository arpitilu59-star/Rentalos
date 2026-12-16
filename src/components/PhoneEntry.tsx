import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { claimRole } from "@/lib/account.functions";

export function PhoneEntry({
  role,
  legacy,
}: {
  role: "tenant" | "landlord";
  legacy: React.ReactNode;
}) {
  const [interactive,setInteractive] = useState(false);
  const [useLegacy, setLegacy] = useState(false);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [number, setNumber] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const claim = useServerFn(claimRole);
  useEffect(() => {
    setInteractive(true);
    const controller = new AbortController();
    const timeout = setTimeout(() => { controller.abort(); setEnabled(false); }, 5000);
    fetch("/api/auth/whatsapp/status", { signal: controller.signal })
      .then((r) => r.json())
      .then((r) => setEnabled(r.available === true))
      .catch(() => {
        if (!controller.signal.aborted) setEnabled(false);
      }).finally(() => clearTimeout(timeout));
    return () => { clearTimeout(timeout); controller.abort(); };
  }, []);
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
        if (live && data.session) await finish();
      })
      .catch(() => {
        if (live) setError("Could not open this account. Please sign in again.");
      });
    return () => {
      live = false;
    };
  }, []); // Initial session also handles a returning verification or OAuth link.
  if (useLegacy) return <>{legacy}</>;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !enabled) return;
    setBusy(true);
    setError("");
    try {
      if (!sentTo) {
        const plain = number.trim().replace(/[\s()-]/g, "");
        const phone = /^\d{10}$/.test(plain) ? "+91" + plain : plain;
        if (!/^\+[1-9]\d{7,14}$/.test(phone))
          throw new Error("Enter a valid mobile number including its country code.");
        const r = await supabase.auth.signInWithOtp({
          phone,
          options: { channel: "sms", data: { intended_role: role } },
        });
        if (r.error) throw r.error;
        setSentTo(phone);
      } else {
        const r = await supabase.auth.verifyOtp({ phone: sentTo, token: otp, type: "sms" });
        if (r.error) throw r.error;
        await finish();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  const owner = role === "landlord";
  return (
    <main className="min-h-screen grid place-items-center bg-background px-4 py-10">
      <div className="w-full max-w-sm">
        <Link to="/" className="text-sm text-primary">
          ← Home
        </Link>
        <section className="mt-4 rounded-3xl border border-border bg-card p-6">
          <img
            src={owner ? "/brand/partner.webp" : "/brand/rentalos.webp"}
            alt={owner ? "RentalOS Partner" : "RentalOS"}
            className="mb-5 h-20 w-auto rounded-xl"
          />
          <h1 className="text-2xl font-semibold">
            {owner ? "Landlord" : "Tenant"} sign in or sign up
          </h1>
          <form onSubmit={submit} className="mt-5 grid gap-4">
            <label className="grid gap-1 text-sm font-medium">
              WhatsApp mobile number
              <input
                type="tel"
                autoComplete="tel"
                required
                readOnly={!!sentTo}
                value={number}
                onChange={(e) => setNumber(e.target.value)}
                placeholder="+91 98765 43210"
                className="rounded-xl border bg-background px-3 py-3"
              />
            </label>
            {sentTo && (
              <>
                <label className="grid gap-1 text-sm">
                  Code sent to {sentTo}
                  <input
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    required
                    value={otp}
                    maxLength={6}
                    onChange={(e) => setOtp(e.target.value)}
                    className="rounded-xl border px-3 py-3 bg-background"
                  />
                </label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setSentTo("");
                    setOtp("");
                    setError("");
                  }}
                  className="text-left text-sm text-primary"
                >
                  Change number or request a new code
                </button>
              </>
            )}
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <button
              disabled={busy || enabled !== true}
              className="rounded-xl bg-primary py-3 font-semibold text-primary-foreground disabled:opacity-50"
            >
              {busy ? "Please wait…" : sentTo ? "Verify and continue" : "Send WhatsApp code"}
            </button>
          </form>
          {enabled !== true && (
            <div className="mt-4 text-sm">
              {enabled === false && <p>WhatsApp sign-in is coming soon. Email sign-in and signup are available today.</p>}
              <button
                className="mt-2 py-2 font-semibold text-primary disabled:opacity-50"
                disabled={!interactive}
                onClick={() => setLegacy(true)}
              >
                Continue with email
              </button>
            </div>
          )}
        </section>
        <Link
          className="mt-4 inline-block text-sm text-primary"
          to={owner ? "/tenant/login" : "/landlord/login"}
        >
          {owner ? "Tenant sign in" : "Landlord sign in"}
        </Link>
      </div>
    </main>
  );
}
