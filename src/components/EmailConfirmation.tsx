import { useEffect, useState, type FormEvent } from "react";
import { MailCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export function EmailConfirmation({
  email,
  resume = false,
  role,
  onEdit,
  onComplete,
}: {
  email: string;
  resume?: boolean;
  role: "tenant" | "landlord";
  onEdit: () => void;
  onComplete: () => Promise<void>;
}) {
  const [code, setCode] = useState("");
  const [requested, setRequested] = useState(false);
  const [wait, setWait] = useState(resume ? 0 : 60);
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
          type: "email",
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
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          shouldCreateUser: false,
          emailRedirectTo: window.location.origin + "/" + role + "/login",
        },
      });
      if (error) throw error;
      setRequested(true);
      setWait(60);
      setCode("");
      setNotice(
        "If this account exists, check your inbox and spam folder for the latest sign-in email.",
      );
    } catch {
      setWait(60);
      setNotice("Could not request a new email. Wait a minute and try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={confirm} className="grid gap-4 rounded-3xl border bg-card p-6">
      <MailCheck className="size-8 text-primary" />
      <h1 className="text-3xl">
        {verified
          ? "Email verified"
          : resume && !requested
            ? "Verify or sign in"
            : "Check your email"}
      </h1>
      {!verified && (
        <>
          <p className="break-words text-sm">
            {resume && !requested
              ? "Enter your existing code or request an email for "
              : "Use the latest code or confirmation link for "}
            <strong>{email}</strong>. Check spam too. If you already have an account, you can sign
            in with your password.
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
      {!verified && !wait && (
        <p className="text-xs text-muted-foreground">
          Still waiting? Request a new code below. For help, email{" "}
          <a href="mailto:support@rentalos.in" className="underline">
            support@rentalos.in
          </a>
          .
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      {resume && !requested && !verified && (
        <button
          type="button"
          disabled={!!wait || busy}
          className="rounded-xl bg-primary px-4 py-3 font-semibold text-primary-foreground disabled:opacity-60"
          onClick={resend}
        >
          {wait ? "Retry in " + wait + "s" : "Send sign-in email"}
        </button>
      )}
      <button
        disabled={busy}
        className="rounded-xl bg-primary px-4 py-3 font-semibold text-primary-foreground disabled:opacity-60"
      >
        {busy ? "Please wait…" : verified ? "Continue" : "Verify and continue"}
      </button>
      {!verified && (
        <>
          {(!resume || requested) && (
            <button
              type="button"
              disabled={busy || wait > 0}
              onClick={resend}
              className="text-sm disabled:opacity-60"
            >
              {wait
                ? "Request email in " + wait + "s"
                : requested
                  ? "Resend code"
                  : "Send sign-in email"}
            </button>
          )}
          <button type="button" disabled={busy} onClick={onEdit} className="text-sm underline">
            Change email or sign in
          </button>
        </>
      )}
    </form>
  );
}
