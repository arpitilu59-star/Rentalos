import { useEffect, useState, type FormEvent } from "react";
import { MailCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export function EmailConfirmation({
  email,
  role,
  onEdit,
  onComplete,
}: {
  email: string;
  role: "tenant" | "landlord";
  onEdit: () => void;
  onComplete: () => Promise<void>;
}) {
  const [code, setCode] = useState("");
  const [wait, setWait] = useState(60);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [verified, setVerified] = useState(false);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);
  async function confirm(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      if (!verified) {
        if (!/^\d{6,10}$/.test(code)) {
          setNotice("Enter the full code from your email.");
          return;
        }
        const { data, error } = await supabase.auth.verifyOtp({
          email,
          token: code,
          type: "signup",
        });
        if (error || !data.session) {
          setNotice("Code invalid or expired. Use your latest email or request a new code.");
          return;
        }
        setVerified(true);
        setCode("");
      }
      await onComplete();
    } catch {
      setNotice("Could not finish signing you in. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function resend() {
    if (wait || busy) return;
    setBusy(true);
    setNotice("");
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: window.location.origin + "/" + role + "/login" },
      });
      if (error) throw error;
      setWait(60);
      setCode("");
      setNotice("Check your inbox and spam folder for the latest code.");
    } catch {
      setNotice("Could not send another email yet. Please wait a minute.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={confirm} className="grid gap-4 rounded-3xl border bg-card p-6">
      <MailCheck className="size-8 text-primary" />
      <h1 className="text-3xl">{verified ? "Email verified" : "Check your email"}</h1>
      {!verified && (
        <>
          <p className="break-words text-sm">
            Enter the code sent to <strong>{email}</strong> or use the confirmation link in the
            email. If you already registered, sign in instead.
          </p>
          <label className="grid gap-2 text-sm font-medium">
            Email verification code
            <input
              required
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6,10}"
              maxLength={10}
              className="rounded-xl border bg-background px-3 py-3 text-xl tracking-widest"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 10))}
            />
          </label>
        </>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      <button
        disabled={busy}
        className="rounded-xl bg-primary px-4 py-3 font-semibold text-primary-foreground disabled:opacity-60"
      >
        {busy ? "Please wait…" : verified ? "Continue" : "Verify and continue"}
      </button>
      {!verified && (
        <>
          <button
            type="button"
            disabled={busy || wait > 0}
            onClick={resend}
            className="text-sm disabled:opacity-60"
          >
            {wait ? "Resend code in " + wait + "s" : "Resend code"}
          </button>
          <button type="button" disabled={busy} onClick={onEdit} className="text-sm underline">
            Change email or sign in
          </button>
        </>
      )}
    </form>
  );
}
