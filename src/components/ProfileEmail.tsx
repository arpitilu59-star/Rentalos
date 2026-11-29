import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export function ProfileEmail() {
  const [email, setEmail] = useState("");
  const [confirmed, setConfirmed] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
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
      setMessage(error ? error.message : "Check your inbox for the confirmation link.");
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
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </div>
  );
}
