import {ProfileEmail} from "@/components/ProfileEmail";
import { createFileRoute, Link, useLocation } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { AccountSettings } from "@/components/AccountSettings";
import { WhatsAppLinkCard } from "@/components/WhatsAppLinkCard";
import { supabase } from "@/integrations/supabase/client";
import { getOwnerId, type Profile } from "@/lib/db";
import { UserRound, Landmark, BadgeCheck, LifeBuoy, MessageCircle, Settings2 } from "lucide-react";

export const Route = createFileRoute("/_authenticated/settings")({ component: SettingsPage });
const tabs = [
  ["profile", "Profile", UserRound],
  ["whatsapp", "WhatsApp", MessageCircle],
  ["help", "Help & feedback", LifeBuoy],
  ["verification", "Document verification", BadgeCheck],
  ["bank", "Bank details", Landmark],
  ["account", "Account", Settings2],
] as const;
const input =
  "mt-2 w-full rounded-xl border border-input bg-background px-3 py-3 outline-none focus:ring-2 focus:ring-ring";

export function SettingsPage() {
  const hash = useLocation({ select: location => location.hash });
  const [tab, setTab] = useState<string>("profile");
  useEffect(() => {
    const selected = tabs.find(([key]) => key === hash);
    setTab(selected?.[0] ?? "profile");
  }, [hash]);
  const navigate = Route.useNavigate();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  async function load() {
    setError("");
    try {
      const id = await getOwnerId();
      const { data, error } = await supabase.from("profiles").select("*").eq("id", id).single();
      if (error) throw error;
      setProfile(data as Profile);
    } catch {
      setError("Your profile could not load. Please try again.");
    }
  }
  useEffect(() => {
    void load();
  }, []);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    setSaved(false);
    setError("");
    try {
      const id = await getOwnerId();
      const patch =
        tab === "bank"
          ? {
              upi_id: profile.upi_id?.trim() || null,
              bank_details: profile.bank_details?.trim() || null,
            }
          : {
              full_name: profile.full_name?.trim() || null,
              business_name: profile.business_name?.trim() || null,
              phone: profile.phone?.trim() || null,
              address: profile.address?.trim() || null,
              city: profile.city?.trim() || null,
            };
      const { error } = await supabase.from("profiles").update(patch).eq("id", id);
      if (error) throw error;
      setSaved(true);
    } catch {
      setError("Changes could not save. Your entries are still here; please retry.");
    } finally {
      setSaving(false);
    }
  }
  const field = (key: keyof Profile, label: string, multiline = false) => (
    <label className="block text-sm font-medium">
      {label}
      {multiline ? (
        <textarea
          rows={3}
          maxLength={400}
          value={profile?.[key] ?? ""}
          onChange={(e) => {
            setProfile((p) => p && { ...p, [key]: e.target.value });
            setSaved(false);
          }}
          className={input}
        />
      ) : (
        <input
          maxLength={160}
          value={profile?.[key] ?? ""}
          onChange={(e) => {
            setProfile((p) => p && { ...p, [key]: e.target.value });
            setSaved(false);
          }}
          className={input}
        />
      )}
    </label>
  );
  return (
    <AppShell>
      <div className="max-w-4xl">
        <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-2 text-muted-foreground">
          Your profile, documents and payment details, in one place.
        </p>
        <div
          role="tablist"
          aria-label="Settings sections"
          className="my-6 flex gap-2 overflow-x-auto pb-2"
        >
          {tabs.map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              role="tab"
              id={`tab-${key}`}
              aria-selected={tab === key}
              aria-controls="settings-panel"
              onClick={() => {
                setTab(key);
                void navigate({ hash: key, replace: true, resetScroll: false });
                setSaved(false);
                setError("");
              }}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${tab === key ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}
            >
              <Icon size={18} />
              {label}
            </button>
          ))}
        </div>
        <section
          id="settings-panel"
          role="tabpanel"
          aria-labelledby={`tab-${tab}`}
          className="rounded-3xl border border-border bg-card p-5 sm:p-7"
        >
          {error && (
            <p role="alert" className="mb-4 text-sm text-destructive">
              {error}{" "}
              {!profile && (
                <button onClick={() => void load()} className="underline">
                  Retry
                </button>
              )}
            </p>
          )}
          {(tab === "profile" || tab === "bank") &&
            (profile ? (
              <form onSubmit={save} className="space-y-5">
                <h2 className="text-xl font-semibold">
                  {tab === "bank" ? "Bank details" : "Profile"}
                </h2>
                {tab === "profile" ? (
                  <>
                    <div className="grid gap-5 sm:grid-cols-2">
                      {field("full_name", "Full name")}
                      {field("business_name", "Business / property name")}
                      {field("phone", "Phone")}
                      {field("city", "City")}
                    </div>
                    {field("address", "Address", true)}
                    <ProfileEmail />
                  </>
                ) : (
                  <>
                    <p className="text-sm text-muted-foreground">
                      These payment details appear on your bills so tenants can pay you directly.
                    </p>
                    {field("upi_id", "UPI ID")}
                    {field("bank_details", "Account holder, account number, bank & IFSC", true)}
                  </>
                )}
                <div className="flex items-center gap-4">
                  <button
                    disabled={saving}
                    className="rounded-xl bg-primary px-5 py-3 font-medium text-primary-foreground disabled:opacity-60"
                  >
                    {saving ? "Saving…" : "Save changes"}
                  </button>
                  {saved && (
                    <p role="status" className="text-sm text-success">
                      Saved successfully
                    </p>
                  )}
                </div>
              </form>
            ) : (
              !error && <p role="status">Loading profile…</p>
            ))}
          {tab === "help" && (
            <div className="space-y-4">
              <h2 className="text-xl font-semibold">Help & feedback</h2>
              <p className="text-muted-foreground">
                Tell us what happened, ask a question or share an idea.
              </p>
              <Link
                to="/contact"
                className="inline-flex rounded-xl bg-primary px-5 py-3 text-primary-foreground"
              >
                Send a query or feedback
              </Link>
              <p className="text-sm">
                <a href="mailto:support@rentalos.in" className="underline">
                  support@rentalos.in
                </a>{" "}
                ·{" "}
                <a href="tel:+919252199283" className="underline">
                  +91 9252199283
                </a>
              </p>
              <Link to="/for-landlords" className="block text-primary underline">
                See the landlord guide
              </Link>
            </div>
          )}
          {tab === "verification" && (
            <div className="space-y-4">
              <h2 className="text-xl font-semibold">Document verification</h2>
              <p className="text-muted-foreground">
                Submit your identity documents and check their review status.
              </p>
              <Link
                to="/verify-identity"
                className="inline-flex rounded-xl bg-primary px-5 py-3 text-primary-foreground"
              >
                Open document verification
              </Link>
            </div>
          )}
          {tab === "whatsapp" && <WhatsAppLinkCard role="landlord" />}
          {tab === "account" && (
            <>
              <AccountSettings onSignedOutTo="/landlord/login" />
            </>
          )}
        </section>
        <p className="mt-5 text-sm text-muted-foreground">
          Room charges are managed beside the rent in{" "}
          <Link to="/rooms" className="text-primary underline">
            Rooms
          </Link>
          .
        </p>
      </div>
    </AppShell>
  );
}
