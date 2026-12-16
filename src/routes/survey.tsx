import { createFileRoute } from "@tanstack/react-router";
import { seo } from "@/lib/seo";
import { ResponseForm } from "@/components/ResponseForm";
export const Route = createFileRoute("/survey")({
  head: () =>
    seo({
      title: "Take the RentalOS survey",
      description:
        "What would help you rent with confidence? Tell us privately in English or Hindi.",
      path: "/survey",
    }),
  component: () => <ResponseForm mode="survey" />,
});
