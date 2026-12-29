import { createFileRoute } from "@tanstack/react-router";
import { PhoneEntry } from "@/components/PhoneEntry";

export const Route = createFileRoute("/landlord/login")({
  validateSearch: (search: Record<string, unknown>): { mode?: "signup"; redirect?: string } => ({
    mode: search.mode === "signup" ? "signup" : undefined,
    redirect: typeof search.redirect === "string" ? search.redirect : undefined,
  }),
  component: LandlordLogin,
  head: () => ({
    meta: [{ title: "Landlord sign in — RentalOS" }, { name: "robots", content: "noindex" }],
  }),
});

function LandlordLogin() {
  const search = Route.useSearch();
  return (
    <PhoneEntry
      role="landlord"
      initialSignup={search.mode === "signup"}
      key={search.mode ?? "login"}
    />
  );
}
