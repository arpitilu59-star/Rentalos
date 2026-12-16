import { createFileRoute } from "@tanstack/react-router";
import { SiteNavbar } from "@/components/SiteNavbar";
import { seo } from "@/lib/seo";
export const Route = createFileRoute("/rental-policy")({
  head: () =>
    seo({
      title: "Rental terms and move-out policy | RentalOS",
      path: "/rental-policy",
      description:
        "Understand advance rent, the single ₹500 refundable hold and how move-out settlement works.",
    }),
  component: Policy,
});
function Policy() {
  return (
    <>
      <SiteNavbar />
      <main className="mx-auto max-w-3xl py-10 px-5 space-y-6 text-base leading-7">
        <a href="/myr/browse" className="text-primary underline">
          ← Find a rental
        </a>
        <h1 className="text-3xl font-bold tracking-tight">Rental terms and move-out policy</h1>
        <p className="bg-accent text-accent-foreground rounded-2xl p-5">
          <strong>Payment status</strong> · The ₹500 hold is planned and is currently inactive.
          RentalOS is not blocking funds today. Do not send a separate deposit to a landlord, agent
          or personal payment link.
        </p>
        <p>
          These terms describe new stays enrolled in this arrangement. Check the written agreement
          before committing. Existing agreements and paid amounts are unchanged.
        </p>
        <h2 className="text-xl font-semibold">One advance and one refundable hold</h2>
        <p>
          At move-in the landlord receives one month of agreed rent in advance. No separate landlord
          security deposit applies. The advance is credited against the last month of the agreed
          stay in that room. The same rent cannot be billed twice.
        </p>
        <p>
          Once enabled, a single ₹500 amount will be reserved against the selected room. A booking
          reservation and the stay hold are the same ₹500. No second ₹500 will be collected. The
          amount is not rent and is not paid to the landlord as a deposit. Cancellation before
          move-in releases the reservation.
        </p>
        <h2 className="text-xl font-semibold">Electricity and additional charges</h2>
        <p>
          Electricity, water, cleaning and other agreed charges are billed after the relevant
          period, starting with the following month. They are not part of the advance. Keep opening
          and closing meter photos for verification.
        </p>
        <h2 className="text-xl font-semibold">When you move out</h2>
        <p>
          The last month is covered by the advance. Settle final verified electricity usage and any
          outstanding agreed charges. Both parties should check the closing reading and record the
          room’s condition.
        </p>
        <p>
          Once active, the ₹500 reservation will be released back to the tenant’s account after
          move-out settlement, less any documented damage attributable to the tenant. Ordinary wear
          is excluded. Deductions must be itemised, supported by evidence and available for the
          tenant to review. Deductions from this hold cannot exceed ₹500.
        </p>
        <p>
          For an incorrect reading, charge, damage deduction or refund, contact{" "}
          <a className="underline" href="mailto:support@rentalos.in">
            support@rentalos.in
          </a>{" "}
          with your booking reference. Never include an OTP, PIN or banking password.
        </p>
      </main>
    </>
  );
}
