import { useState } from "react";
import { ReceiptText, Share2 } from "lucide-react";
import { rentalCost, type CostInput } from "@/lib/rental-cost";
import { SITE_URL } from "@/lib/seo";
export function RentalCost({ room }: { room: CostInput & { id: string } }) {
  const [copy, setCopy] = useState("");
  const { lines, total, caption } = rentalCost(room);
  const url = SITE_URL + "/myr/room/" + room.id;
  const caveat =
    "The advance covers the final month. Electricity and other agreed charges are billed from the following month. The single ₹500 hold is not active yet.";
  const text = [
    "RentalOS · Before your visit",
    ...lines.map(([k, v]) => k + " · " + v),
    total == null ? caption : "Rent advance · " + caption,
    caveat,
  ].join("\n");
  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title: "RentalOS · Cost breakdown", text, url });
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(text + "\n" + url);
      setCopy("copied");
    } catch {
      setCopy("manual");
    }
  }
  return (
    <section
      id="costs"
      className="my-5 rounded-3xl border border-border bg-card p-5 text-sm scroll-mt-24"
    >
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <h2 className="font-semibold text-lg flex gap-2 items-center">
          <ReceiptText className="size-5 text-primary" />
          Before your visit
        </h2>
        <button
          className="inline-flex items-center gap-2 rounded-full bg-primary text-primary-foreground px-4 py-2"
          onClick={share}
        >
          <Share2 className="size-4" />
          {copy === "copied" ? "Breakdown copied" : "Share costs"}
        </button>
      </div>
      <dl className="mt-3 divide-y divide-border">
        {lines.map(([label, value], i) => (
          <div key={i} className="flex justify-between gap-4 py-2">
            <dt className="min-w-0 [overflow-wrap:anywhere]">{label}</dt>
            <dd className="font-medium text-right tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-2 rounded-xl flex flex-wrap gap-2 px-4 py-3 bg-[#103c30] text-[#fff8e8] justify-between font-semibold">
        <span>Rent advance</span>
        <span className="text-[#d9edb3]">{caption}</span>
      </div>
      <p className="mt-3 text-xs leading-5 text-muted-foreground">
        {caveat} <a href="/rental-policy" className="text-primary underline">Read the rental and move-out policy</a>
      </p>
      {copy === "manual" && (
        <textarea
          className="w-full mt-3 bg-background"
          aria-label="Cost summary to copy"
          rows={7}
          readOnly
          value={text + "\n" + url}
          onFocus={(e) => e.currentTarget.select()}
        />
      )}
    </section>
  );
}
