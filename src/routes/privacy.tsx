import {useEffect,useState} from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteNavbar } from "@/components/SiteNavbar";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/privacy")({
  component: PrivacyPage,
  head: () =>
    seo({
      title: "Privacy Policy — Rentalos",
      description: "What data Rentalos collects, why, who can see it, and how you can delete it.",
      path: "/privacy",
    }),
});

const items: [string, string][] = [
  [
    "Room visit insights",
    "We count room-page views, saves, full-video completions, offers and bookings. Views are deduplicated per room, viewer and day; anonymous visitors use a signed first-party cookie. Raw IP addresses are not stored in these analytics. Owners receive counts, not visitor identities. Engagement records are deleted after 90 days. Repeated visits on different days can count again; these counts are not proof of an in-person visit.",
  ],
  [
    "Offers and contact privacy",
    "Your landlord's minimum acceptable rent stays private. An approved offer has a confirmation deadline. Your agreed rent and accepted terms are recorded when you confirm; existing tenants' rents are not changed. Contact details on rent offers remain private until booking confirmation. RentalOS does not support discrimination based on religion, caste, gender or other protected characteristics.",
  ],
  [
    "Support queries",
    "When you submit the support form, we store your name, reply email, optional phone, subject and query and send them to support@rentalos.in through our email provider. These records are retained for up to 180 days to handle support and prevent duplicate submissions. Do not include passwords, OTPs or card details.",
  ],
  [
    "What we collect",
    'Your account details (name, email, mobile number), the rental activity you create (booking requests, bills, payment proofs, maintenance tickets, meter readings), photos or documents you choose to upload (payment screenshots, complaint photos, meter photos, ID documents), your roommate profile if you create one, and a push-notification token for the app. If you tap "Near me", your phone\'s location is used on your device to sort rooms by distance; we do not store it.',
  ],
  [
    "Why we use it",
    "To run the service: connect tenants with owners, record rent and bills, verify identities, show the right notifications, and keep the platform safe from fraud.",
  ],
  [
    "Who can see it",
    "Owners see the details of tenants who requested or live in their property (name, mobile, booking terms accepted, bills, tickets, readings). Rentalos admins can see ID documents you upload so they can verify you; these are kept in a private store and are never shown to other tenants. Roommate chat hides phone numbers and emails. We do not sell your data.",
  ],
  [
    "Documents and photos",
    "ID documents and proofs are stored privately and opened only through short-lived links. Please upload only what is needed.",
  ],
  [
    "Keeping and deleting data",
    "You can delete your account any time from the app (Profile → Delete my account) or by contacting us. Deleting the account removes your sign-in; some records tied to a tenancy (for example bills an owner issued) may remain with the owner for their accounting.",
  ],
  ["Children", "Rentalos is meant for adults who can enter a rental agreement."],
  [
    "Property location and invitations",
    "RentalOS Partner uses location when you set up a property. The property address and map position are stored and may be shown on the listing. PG owners can submit room and bed assignments, resident names, phone numbers and move-in dates. WhatsApp invitations use the RentalOS business sender and require recorded permission. Delivery and opt-out records help prevent repeat invitations.",
  ],
  ["Changes", "If we change this policy we will update this page."],
];

function PrivacyPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteNavbar />
      <main className="mx-auto max-w-3xl px-4 py-12">
        <RestoreAccount/>
        <h1 className="text-3xl font-semibold tracking-tight">Privacy Policy</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          RentalOS and RentalOS Partner · Website and mobile apps.
        </p>
        <section id="delete-account" className="mt-8 scroll-mt-24 rounded-2xl border bg-card p-6">
          <h2 className="text-xl font-semibold">
            Delete your account or request removal of specific data
          </h2>
          <p className="mt-3 leading-relaxed">
            For RentalOS or RentalOS Partner, contact support from your registered email. Use the
            subject “Delete my account” to request deletion of your sign-in and profile, or “Delete
            specific data” to request removal of individual records and keep your account. Tell us
            which app and records you mean. A shared sign-in can affect both roles. We may need to
            confirm account ownership. Never include passwords, codes or identity documents.
          </p>
          <p className="mt-3 leading-relaxed">
            If you choose deletion after 60 days we disable login and retain the account during that period.
            Request a one-time recovery link from support using your verified email before the deadline.
            WhatsApp and notifications must be connected again after recovery. After 60 days we queue permanent deletion.
            Immediate deletion has no recovery period.
          </p>
          <p className="mt-3 leading-relaxed">
            Owners may keep tenancy bills for accounting. Support requests are kept for up to 180
            days. You can also use the support form without signing in.
          </p>
          <div className="mt-4 flex flex-wrap gap-4 text-primary underline">
            <a href="mailto:support@rentalos.in?subject=Delete%20my%20account">
              Email support@rentalos.in
            </a>
            <Link to="/contact">Open support form</Link>
          </div>
        </section>
        <div className="mt-8 space-y-6">
          {items.map(([h, b]) => (
            <section key={h}>
              <h2 className="text-lg font-semibold">{h}</h2>
              <p className="mt-1 text-sm text-muted-foreground leading-relaxed">{b}</p>
            </section>
          ))}
        </div>
        <p className="mt-10 text-sm">
          Questions or deletion requests?{" "}
          <Link to="/contact" className="text-primary underline">
            Contact us
          </Link>
          .
        </p>
      </main>
    </div>
  );
}

function RestoreAccount(){
 const [token,setToken]=useState(""),[status,setStatus]=useState(""),[busy,setBusy]=useState(false);
 useEffect(()=>{const value=location.hash.match(/^#restore=([a-f0-9]{64})$/)?.[1];if(value){setToken(value);history.replaceState(history.state,"",location.pathname);}},[]);
 if(!token && !status)return null;
 return <section className="mb-8 rounded-2xl border p-5"><h2 className="text-2xl">Cancel account deletion</h2>
 {token && <button className="mt-4 rounded-xl bg-primary p-3 text-primary-foreground" disabled={busy} onClick={async()=>{
 setBusy(true);try{const res=await fetch("/api/auth/restore",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token}),redirect:"error"});
 if(res.ok && (await res.json()).ok){setStatus("Account restored. Login with your email and password. You can reconnect WhatsApp in Profile.");setToken("");}
 else setStatus("Link expired or unavailable. Contact support@rentalos.in.");}catch{setStatus("Connection failed. Try again.");}finally{setBusy(false)}
 }}>Restore my account</button>}<p role="status">{status}</p></section>
}
