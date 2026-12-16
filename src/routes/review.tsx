import { createFileRoute } from "@tanstack/react-router";
import { seo } from "@/lib/seo";
import { ResponseForm } from "@/components/ResponseForm";
export const Route = createFileRoute("/review")({
  head: () =>
    seo({
      title: "Review RentalOS",
      description:
        "Share your experience using RentalOS. Publish a named review in English or Hindi.",
      path: "/review",
    }),
  component: () => <ResponseForm mode="review" />,
});
