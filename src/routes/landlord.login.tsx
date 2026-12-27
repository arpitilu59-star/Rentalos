import { signupAddressIssue } from "@/lib/signup-address";
import { EmailConfirmation } from "@/components/EmailConfirmation";
import { PortalShell } from "@/components/PortalShell";
import { PhoneEntry } from "@/components/PhoneEntry";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { claimRole } from "@/lib/account.functions";
import { ForgotPassword } from "@/components/ForgotPassword";
import { Loader2 } from "lucide-react";

export const Route = createFileRoute("/landlord/login")({
  validateSearch: (search: Record<string, unknown>): { mode?: "signup"; redirect?: string } => ({
    mode: search.mode === "signup" ? "signup" : undefined,
    redirect: typeof search.redirect === "string" ? search.redirect : undefined,
  }),
  component: () => <PhoneEntry role="landlord" legacy={<LandlordLogin />} />,
  head: () => ({
    meta: [{ title: "Landlord sign in — RentalOS" }, { name: "robots", content: "noindex" }],
  }),
});

function LandlordLogin() {
  const nav = useNavigate();
  const claim = useServerFn(claimRole);
  const search = Route.useSearch();
  const [mode, setMode] = useState<"signin" | "signup">(search.mode ?? "signin");
  const [forgot, setForgot] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [pendingEmail, setPendingEmail] = useState("");
  const [resume, setResume] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      if (mode === "signup") {
        const issue = signupAddressIssue(email);
        if (issue) {
          setError(issue);
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/landlord/login`,
            data: { full_name: name, intended_role: "landlord" },
          },
        });
        if (error) throw error;
        if (!data.session) {
          setResume(data.user?.identities?.length === 0);
          setPendingEmail(email.trim());
          setPassword("");
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error?.code === "email_not_confirmed") {
          setPassword("");
          setResume(true);
          setPendingEmail(email.trim());
          return;
        }
        if (error) throw error;
      }
      await claim({ data: { role: "landlord" } });
      nav({ to: "/rentdesk" });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setLoading(false);
    }
  };

  if (pendingEmail)
    return (
      <PortalShell role="landlord">
        <EmailConfirmation
          resume={resume}
          email={pendingEmail}
          role="landlord"
          onEdit={() => setPendingEmail("")}
          onComplete={async () => {
            await claim({ data: { role: "landlord" } });
            nav({ to: "/rentdesk" });
          }}
        />
      </PortalShell>
    );

  return (
    <PortalShell role="landlord">
      <div className="rounded-2xl bg-card border border-border p-6 shadow-card">
        <div className="grid grid-cols-2 rounded-lg bg-muted p-1 text-xs font-medium mb-4">
          <button
            type="button"
            onClick={() => {
              setMode("signin");
              setForgot(false);
              setError(null);
            }}
            className={`py-1.5 rounded-md transition ${mode === "signin" ? "bg-card shadow-sm" : "text-muted-foreground"}`}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("signup");
              setForgot(false);
              setError(null);
            }}
            className={`py-1.5 rounded-md transition ${mode === "signup" ? "bg-card shadow-sm" : "text-muted-foreground"}`}
          >
            Create account
          </button>
        </div>

        {forgot ? (
          <ForgotPassword initialEmail={email} onBack={() => setForgot(false)} />
        ) : (
          <>
            <form onSubmit={submit} className="space-y-3">
              {mode === "signup" && (
                <Field label="Full name">
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className={input}
                  />
                </Field>
              )}
              <p className="text-xs text-muted-foreground">
                Already use RentalOS? Sign in with the same email for a separate landlord workspace.
              </p>
              <Field label="Email">
                <input
                  required
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={input}
                />
              </Field>
              <Field label="Password">
                <input
                  required
                  type="password"
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={input}
                />
              </Field>
              {mode === "signin" && (
                <div className="text-right -mt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setForgot(true);
                      setError(null);
                    }}
                    className="text-xs text-primary hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
              )}
              {error && <p className="text-xs text-destructive">{error}</p>}
              <button
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-primary text-primary-foreground px-4 py-2.5 text-sm font-medium disabled:opacity-60"
              >
                {loading && <Loader2 className="size-4 animate-spin" />}
                {mode === "signup" ? "Create account" : "Sign in as landlord"}
              </button>
            </form>
            {mode === "signin" && (
              <button
                type="button"
                disabled={loading}
                className="mt-4 w-full rounded-lg border border-border px-3 py-2.5 text-sm font-medium text-primary disabled:opacity-60"
                onClick={() => {
                  const issue = signupAddressIssue(email);
                  if (issue) {
                    setError(issue);
                    return;
                  }
                  setPassword("");
                  setError(null);
                  setResume(true);
                  setPendingEmail(email.trim());
                }}
              >
                Sign in by email or verify a pending account
              </button>
            )}
          </>
        )}

        <p className="mt-4 text-center text-xs text-muted-foreground">
          Looking for a room?{" "}
          <Link to="/tenant/login" className="text-primary font-medium hover:underline">
            Tenant login
          </Link>
        </p>
      </div>
    </PortalShell>
  );
}

const input =
  "w-full px-3 py-2 rounded-lg bg-background border border-input outline-none focus:ring-2 ring-ring/40 text-sm";
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}
