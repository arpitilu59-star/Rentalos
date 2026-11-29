import { createFileRoute } from "@tanstack/react-router";
import { RentalGuide } from "@/components/RentalGuide";
import { seo } from "@/lib/seo";

export const Route = createFileRoute("/for-landlords")({
  head: () =>
    seo({
      title: "Landlord guide · RentalOS",
      description: "Learn to list a room, handle requests and prepare bills.",
      path: "/for-landlords",
    }),
  component: () => <RentalGuide owner />,
});
