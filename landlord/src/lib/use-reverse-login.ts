// Kept identical in all three independently built clients. See reverse-login.test.ts.
import { useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
type Options = {
  role: "tenant" | "landlord";
  auth: SupabaseClient["auth"];
  base: string;
  finish: () => Promise<void>;
  open?: (url: string) => Promise<void>;
  initialSignup?: boolean;
};
type Pending = {
  ref: string;
  secret: string;
  url: string;
  phone: string;
  email?: string;
  signup: boolean;
};
const errors: Record<string, string> = {
  invalid: "Check your email and phone number.",
  limited: "Too many requests. Wait before trying again or use email login.",
  unavailable: "WhatsApp is unavailable. Try again or use email login.",
  expired: "Request expired, cancelled or already used. Start again.",
  badCode: "Use the latest email code. After five attempts, start again.",
  useEmail:
    "Use email login. To register this number, choose Sign up with your existing email and verify both.",
};
export function useReverseLogin({ role, auth, base, open, finish, initialSignup }: Options) {
  const [mode, setMode] = useState<"signup" | "whatsapp" | "email" | "password">(
    initialSignup ? "signup" : "whatsapp",
  );
  const signup = mode === "signup",
    direct = mode === "email",
    passwordMode = mode === "password";
  const [email, setEmail] = useState("");
  const [number, setNumber] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const lock = useRef(false),
    retry = useRef(0),
    grant = useRef("");
  const request = async (action: string, values: object) => {
    const ac = new AbortController();
    const timeout = setTimeout(() => ac.abort(), 20000);
    try {
      const r = await fetch(base + "/api/auth/whatsapp/reverse", {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: ac.signal,
        redirect: "error",
        body: JSON.stringify({ ...values, action, role }),
      });
      const data = await r.json().catch(() => null);
      if (!r.ok || !data?.state) throw Error(errors[data?.state] || errors.unavailable);
      return data;
    } finally {
      clearTimeout(timeout);
    }
  };
  async function run(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setInfo("");
    try {
      await fn();
    } catch (e) {
      setError(
        e instanceof Error && e.name === "Error"
          ? e.message
          : "Connection interrupted. Please try again.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const address = email.trim().toLowerCase();
  const checkEmail = () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) throw Error("Enter a valid email address.");
  };
  async function sendEmail() {
    checkEmail();
    if (signup && !grant.current) throw Error("Confirm your WhatsApp number first.");
    if (!direct && !signup) throw Error("Choose email login.");
    if (Date.now() < retry.current) throw Error("Wait a minute before requesting another code.");
    retry.current = Date.now() + 60000;
    const { error } = await auth.signInWithOtp({
      email: address,
      options: {
        shouldCreateUser: signup && !sent,
        ...(signup && !sent
          ? {
              data: {
                intended_role: role,
                full_name: name.trim(),
                wa_signup_ticket: grant.current,
              },
            }
          : {}),
        emailRedirectTo: (base || window.location.origin) + "/" + role + "/login",
      },
    });
    if (error)
      throw Error("Could not send the email code. Check the address and try again in a minute.");
    setSent(true);
    setCode("");
    setInfo("Check your inbox and spam folder for the latest code.");
  }
  function fields(p: Pending) {
    const { ref, secret, phone, email, signup } = p;
    return { ref, secret, phone, email, signup };
  }
  function change(next: typeof mode) {
    if (lock.current) return;
    if (pending) void request("cancel", fields(pending)).catch(() => {});
    grant.current = "";
    setPending(null);
    setSent(false);
    setError("");
    setInfo("");
    setCode("");
    setPassword("");
    setMode(next);
  }
  const submit = () =>
    run(async () => {
      if (sent && !/^\d{6,10}$/.test(code)) throw Error("Enter the complete email code.");
      if (passwordMode) {
        checkEmail();
        const { error } = await auth.signInWithPassword({ email: address, password });
        if (error) throw Error("Check your email and password or request a password reset.");
        return finish();
      }
      if (direct) {
        if (!sent) return sendEmail();
        const { data, error } = await auth.verifyOtp({
          email: address,
          token: code,
          type: "email",
        });
        if (error || !data.session) throw Error("Invalid or expired code. Use the latest email.");
        return finish();
      }
      if (!pending) {
        const raw = number.trim().replace(/[\s()-]/g, "");
        const phone = /^[6-9]\d{9}$/.test(raw) ? "+91" + raw : raw;
        if (!/^\+[1-9]\d{7,14}$/.test(phone))
          throw Error("Enter your WhatsApp number with country code.");
        if (signup) {
          checkEmail();
          if (!name.trim() || name.trim().length > 120) throw Error("Enter your full name.");
        }
        const details = { phone, signup, email: signup ? address : undefined };
        const start = await request("start", details);
        if (!/^https:\/\/wa\.me\/[1-9]\d{7,14}\?text=/.test(start.url))
          throw Error(errors.unavailable);
        setPending({ ref: start.ref, secret: start.secret, url: start.url, ...details });
        if (open) await open(start.url);
        return;
      }
      const result = await request(sent ? "verify" : "check", {
        ...fields(pending),
        ...(sent ? { code } : {}),
      });
      if (result.state === "waiting")
        throw Error(
          "Send the message from your own number, tap Approve in WhatsApp, then check again.",
        );
      if (signup && result.state === "email" && result.ticket) {
        grant.current = result.ticket;
        return sendEmail();
      }
      if (
        result.state !== "signedIn" ||
        !result.session?.access_token ||
        !result.session?.refresh_token
      )
        throw Error(errors.unavailable);
      const { error } = await auth.setSession(result.session);
      if (error) throw Error("Could not open your account. Continue with email.");
      await finish();
    });
  return {
    mode,
    change,
    signup,
    direct,
    passwordMode,
    email,
    setEmail,
    number,
    setNumber,
    name,
    setName,
    password,
    setPassword,
    pending,
    code,
    setCode,
    sent,
    busy,
    error,
    info,
    submit,
    resend: () => run(sendEmail),
    reopen: () =>
      run(async () => {
        if (open && pending) await open(pending.url);
      }),
    resetPassword: () =>
      run(async () => {
        checkEmail();
        if (Date.now() < retry.current)
          throw Error("Wait a minute before requesting another email.");
        retry.current = Date.now() + 60000;
        const { error } = await auth.resetPasswordForEmail(address, {
          redirectTo: (base || window.location.origin) + "/reset-password",
        });
        if (error) throw Error("Could not request a reset link. Try again later.");
        setInfo("If registered, check your email for a password reset link.");
      }),
    title: sent
      ? "Verify email and continue"
      : passwordMode
        ? "Sign in with password"
        : direct
          ? "Send email OTP"
          : pending
            ? signup
              ? "I approved · Send email OTP"
              : "I approved · Sign in"
            : "Verify with WhatsApp",
  };
}
