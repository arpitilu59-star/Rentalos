import { PgOwners } from "@/components/rental-life/Owners";
import { createFileRoute } from "@tanstack/react-router";
import { RentalGuide } from "@/components/RentalGuide";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/for-landlords")({
  head: () =>
    seo({
      title: "PG owner tools and vacancy calculator · RentalOS Partner",
      description:
        "Try a PG room demo, calculate vacancy losses and list your property. Available in English and Hindi.",
      path: "/for-landlords",
    }),
  validateSearch: (q: Record<string, unknown>): { lang?: string; guide?: number } => ({
    lang: q.lang === "hi" ? "hi" : undefined,
    guide: String(q.guide) === "1" ? 1 : undefined,
  }),
  component: OwnerPage,
});

function OwnerPage() {
  const { lang, guide } = Route.useSearch();
  return guide ? <RentalGuide owner /> : <PgOwners hi={lang === "hi"} />;
}
