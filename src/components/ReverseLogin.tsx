import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { MessageCircle, Mail, ShieldCheck } from "lucide-react";
import { PortalShell } from "./PortalShell";
import { supabase } from "@/integrations/supabase/client";
import { useReverseLogin } from "@/lib/use-reverse-login";

export function ReverseLogin({
  role,
  finish,
  initialSignup,
}: {
  role: "tenant" | "landlord";
  finish: () => Promise<void>;
  initialSignup: boolean;
}) {
  const r = useReverseLogin({
    role,
    finish,
    auth: supabase.auth,
    base: "",
    initialSignup,
    open: async (url) => {
      if (window.matchMedia("(max-width: 767px)").matches)
        window.open(url, "_blank", "noopener,noreferrer");
    },
  });
  const [qr, setQr] = useState("");
  const url = r.pending?.url;
  useEffect(() => {
    let live = true;
    setQr("");
    if (url && window.matchMedia("(min-width: 768px)").matches) {
      void import("qrcode")
        .then((q) => q.toDataURL(url, { margin: 2, width: 190 }))
        .then((src) => {
          if (live) setQr(src);
        })
        .catch(() => {});
    }
    return () => {
      live = false;
    };
  }, [url]);
  const field = "w-full rounded-xl bg-background border p-3 mt-1";
  const choice =
    "flex justify-center gap-2 items-center p-2.5 text-sm rounded-xl font-semibold aria-pressed:bg-card aria-pressed:shadow-sm";
  const link = "text-sm font-semibold text-primary underline underline-offset-4";
  return (
    <PortalShell role={role}>
      <section className="grid gap-4 rounded-3xl border bg-card p-6 sm:p-7">
        <header className="space-y-2">
          <h2 className="text-3xl">
            {r.sent
              ? "Check your email"
              : r.pending
                ? "Confirm in WhatsApp"
                : r.signup
                  ? "Create account"
                  : r.passwordMode
                    ? "Password login"
                    : "Sign in with OTP"}
          </h2>
          <p className="text-sm text-muted-foreground break-words">
            {r.sent
              ? "Enter the latest code for " + r.email + "."
              : r.pending
                ? "Send the prepared message from " +
                  r.pending.phone +
                  " within 5 minutes. Confirm the request in WhatsApp, then return here."
                : r.signup
                  ? "Verify your WhatsApp number first, then enter your email OTP."
                  : r.passwordMode
                    ? "Use your registered email and password."
                    : "Choose WhatsApp verification or an email code."}
          </p>
        </header>
        {!r.signup && !r.passwordMode && !r.pending && !r.sent && (
          <div className="grid grid-cols-2 bg-muted rounded-xl p-1">
            <button
              disabled={r.busy}
              aria-pressed={!r.direct}
              className={choice}
              onClick={() => r.change("whatsapp")}
            >
              <MessageCircle size={16} />
              WhatsApp
            </button>
            <button
              disabled={r.busy}
              aria-pressed={r.direct}
              className={choice}
              onClick={() => r.change("email")}
            >
              <Mail size={16} />
              Email OTP
            </button>
          </div>
        )}
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void r.submit();
          }}
        >
          {r.sent ? (
            <fieldset disabled={r.busy} className="grid gap-3">
              {r.signup && (
                <div className="flex gap-2 items-center text-sm">
                  <ShieldCheck size={18} />
                  WhatsApp confirmed
                </div>
              )}
              <label className="text-sm">
                Email verification code
                <input
                  className={field}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  pattern="[0-9]{6,10}"
                  maxLength={10}
                  value={r.code}
                  onChange={(e) => r.setCode(e.target.value)}
                />
              </label>
              <button type="button" className={link} onClick={r.resend}>
                Resend email code
              </button>
            </fieldset>
          ) : r.pending ? (
            <div className="grid gap-3 justify-items-center">
              {qr && (
                <img
                  src={qr}
                  className="hidden md:block rounded-xl"
                  alt="Scan with your phone to open WhatsApp"
                  width={190}
                  height={190}
                />
              )}
              <a
                className="flex w-full justify-center gap-2 items-center rounded-xl bg-[#106b48] text-white py-3 font-semibold"
                href={r.pending.url}
                rel="noreferrer noopener"
                target="_blank"
              >
                <MessageCircle size={18} />
                Open WhatsApp
              </a>
              <p className="text-xs text-muted-foreground">
                Match reference <strong>{r.pending.ref.slice(-6)}</strong>. Never forward a login
                request.
              </p>
            </div>
          ) : (
            <fieldset disabled={r.busy} className="grid gap-4">
              {r.signup && (
                <label className="text-sm font-medium">
                  Full name
                  <input
                    className={field}
                    autoComplete="name"
                    required
                    maxLength={120}
                    value={r.name}
                    onChange={(e) => r.setName(e.target.value)}
                  />
                </label>
              )}
              {!r.passwordMode && !r.direct && (
                <label className="text-sm font-medium">
                  WhatsApp number
                  <input
                    className={field}
                    type="tel"
                    autoComplete="tel"
                    placeholder="+91 98765 43210"
                    required
                    value={r.number}
                    onChange={(e) => r.setNumber(e.target.value)}
                  />
                </label>
              )}
              {r.mode !== "whatsapp" && (
                <label className="text-sm font-medium">
                  Email address
                  <input
                    className={field}
                    type="email"
                    autoComplete="email"
                    required
                    value={r.email}
                    onChange={(e) => r.setEmail(e.target.value)}
                  />
                </label>
              )}
              {r.passwordMode && (
                <>
                  <label className="text-sm font-medium">
                    Password
                    <input
                      type="password"
                      autoComplete="current-password"
                      className={field}
                      value={r.password}
                      required
                      onChange={(e) => r.setPassword(e.target.value)}
                    />
                  </label>
                  <button type="button" className={link} onClick={r.resetPassword}>
                    Forgot password?
                  </button>
                </>
              )}
            </fieldset>
          )}
          {r.error && (
            <p role="alert" className="text-sm text-destructive">
              {r.error}
            </p>
          )}
          {r.info && (
            <p role="status" className="text-sm text-muted-foreground">
              {r.info}
            </p>
          )}
          <button
            disabled={r.busy}
            className="rounded-xl bg-primary text-primary-foreground py-3 font-semibold disabled:opacity-50"
          >
            {r.busy ? "Please wait…" : r.title}
          </button>
        </form>
        {(r.pending || r.sent) && (
          <button disabled={r.busy} onClick={() => r.change(r.mode)} className={link}>
            Start again
          </button>
        )}
        {!r.signup && !r.passwordMode ? (
          <div className="flex flex-wrap justify-between gap-3">
            <button disabled={r.busy} className={link} onClick={() => r.change("password")}>
              Log in with password
            </button>
            <button disabled={r.busy} className={link} onClick={() => r.change("signup")}>
              Sign up
            </button>
          </div>
        ) : (
          <button disabled={r.busy} className={link} onClick={() => r.change("whatsapp")}>
            Back to OTP login
          </button>
        )}
        {r.pending && !r.signup && (
          <button disabled={r.busy} className={link} onClick={() => r.change("email")}>
            Use email OTP
          </button>
        )}
      </section>
      <Link
        className="inline-block mt-4 text-sm text-primary"
        to={role === "landlord" ? "/tenant/login" : "/landlord/login"}
      >
        {role === "landlord" ? "Tenant sign in" : "Landlord sign in"}
      </Link>
    </PortalShell>
  );
}
