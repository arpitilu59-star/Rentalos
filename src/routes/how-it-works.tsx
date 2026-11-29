import { createFileRoute } from "@tanstack/react-router";
import { RentalGuide } from "@/components/RentalGuide";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/how-it-works")({
  head: () =>
    seo({
      title: "How renting works · RentalOS",
      description: "Find a rental, review the room video and terms, and send a booking request.",
      path: "/how-it-works",
    }),
  component: () => <RentalGuide />,
});
