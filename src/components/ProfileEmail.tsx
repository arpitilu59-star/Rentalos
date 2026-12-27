import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export function ProfileEmail() {
  const [email, setEmail] = useState("");
  const [confirmed, setConfirmed] = useState("");
  const [pending, setPending] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function verifyCode() {
    if (busy || !pending) return;
    setBusy(true);
    try {
      const { data: before } = await supabase.auth.getUser();
      if (!before.user) throw Error();
      const { error } = await supabase.auth.verifyOtp({
        email: pending,
        type: "email_change",
        token: code.trim(),
      });
      if (error) throw error;
      setCode("");
      const { data } = await supabase.auth.getUser();
      if (
        data.user?.id === before.user.id &&
        data.user.email_confirmed_at &&
        data.user.email?.toLowerCase() === pending.toLowerCase()
      ) {
        setConfirmed(pending);
        setPending("");
        setMessage("Email verified for your RentalOS sign-in.");
      } else
        setMessage("If you are changing email, confirm the message in your previous inbox too.");
    } catch {
      setMessage("Check the latest code for this email and try again.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    let live = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (live && data.user) {
        setEmail(data.user.email ?? "");
        if (data.user.email_confirmed_at) setConfirmed(data.user.email ?? "");
      }
    });
    return () => {
      live = false;
    };
  }, []);
  async function verify() {
    if (busy) return;
    const address = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setMessage("Enter a valid email address.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const { error } = await supabase.auth.updateUser(
        { email: address },
        { emailRedirectTo: location.origin + location.pathname },
      );
      if (!error) {
        setPending(email.trim());
        setCode("");
      }
      setMessage(
        error
          ? error.message
          : "Check your email for a code or link. Changing email may also require confirmation in your previous inbox.",
      );
    } catch {
      setMessage("Could not send a verification email. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-2">
      <label className="grid gap-1 text-sm font-medium">
        Email address
        <input
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="rounded-xl border bg-background px-3 py-2"
        />
      </label>
      {confirmed && confirmed === email ? (
        <p className="text-sm">Verified email</p>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={verify}
          className="w-fit py-2 text-sm font-semibold text-primary"
        >
          {busy ? "Sending…" : "Verify email"}
        </button>
      )}
      {pending && pending === email.trim() && (
        <>
          <label className="grid gap-2 text-sm">
            Email verification code
            <input
              className="rounded-xl border bg-background px-3 py-2"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              maxLength={10}
            />
          </label>
          <button
            type="button"
            className="rounded-xl bg-primary p-3 text-primary-foreground"
            disabled={busy || code.length < 6}
            onClick={verifyCode}
          >
            Confirm email code
          </button>
        </>
      )}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </div>
  );
}
