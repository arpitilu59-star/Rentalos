import { createFileRoute } from "@tanstack/react-router";
import { PhoneEntry } from "@/components/PhoneEntry";

export const Route = createFileRoute("/tenant/login")({
  validateSearch: (search: Record<string, unknown>): { mode?: "signup"; redirect?: string } => ({
    mode: search.mode === "signup" ? "signup" : undefined,
    redirect: typeof search.redirect === "string" ? search.redirect : undefined,
  }),
  component: TenantLogin,
  head: () => ({
    meta: [{ title: "Tenant sign in — RentalOS" }, { name: "robots", content: "noindex" }],
  }),
});

function TenantLogin() {
  const search = Route.useSearch();
  return (
    <PhoneEntry
      role="tenant"
      initialSignup={search.mode === "signup"}
      key={search.mode ?? "login"}
    />
  );
}
