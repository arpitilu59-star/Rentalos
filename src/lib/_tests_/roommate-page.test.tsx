// @vitest-environment happy-dom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Route } from "@/routes/myr/roommates";

const api = vi.hoisted(() => ({
  session: vi.fn(),
  matches: vi.fn(),
  navigate: vi.fn(),
  save: vi.fn(),
  invite: vi.fn(),
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  createFileRoute: () => (options: object) => ({ options }),
  useNavigate: () => api.navigate,
  Link: "a",
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: api.session } },
}));
vi.mock("@/lib/roommate-chat.functions", () => ({ startRoommateChat: vi.fn() }));
vi.mock("@/lib/myr-roommate.functions", () => ({
  saveRoommateProfile: api.save,
  getRoommateMatches: api.matches,
  inviteToRoom: api.invite,
  stopLookingForRoommate: vi.fn(),
}));
vi.mock("@/components/BrandWordmark", () => ({ BrandWordmark: () => null }));

const Page = Route.options.component as React.ComponentType;
let root: ReturnType<typeof createRoot>;
beforeEach(async () => {
  await Route.options.component?.preload?.();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.resetAllMocks();
  api.session.mockResolvedValue({ data: { session: {} } });
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("recovers without resending a profile or invitation after two connection failures", async () => {
  api.matches
    .mockRejectedValueOnce(new TypeError("Failed to fetch"))
    .mockRejectedValueOnce(new TypeError("Failed to fetch"))
    .mockResolvedValue({ matches: [], myProfile: { looking_for_roommate: true } });
  await act(async () => root.render(<Page />));
  expect(document.querySelector('[role="alert"]')).toBeTruthy();
  expect(api.matches).toHaveBeenCalledTimes(2);
  const retry = document.querySelector("button")!;
  await act(async () => {
    retry.click();
    retry.click();
  });
  expect(document.querySelector("h1")?.textContent).toBe("Your matches");
  expect(api.matches).toHaveBeenCalledTimes(3);
  expect(api.save).not.toHaveBeenCalled();
  expect(api.invite).not.toHaveBeenCalled();
});
it("keeps the sign-in redirect when signed out", async () => {
  api.session.mockResolvedValue({ data: { session: null } });
  await act(async () => root.render(<Page />));
  expect(api.navigate).toHaveBeenCalledWith({
    to: "/tenant/login",
    search: { redirect: "/myr/roommates" },
  });
  expect(api.matches).not.toHaveBeenCalled();
});
it("does not interpret a failed session lookup as a new profile", async () => {
  api.session.mockResolvedValue({ data: { session: null }, error: new Error("unavailable") });
  await act(async () => root.render(<Page />));
  expect(document.querySelector('[role="alert"]')).toBeTruthy();
  expect(document.querySelector("form")).toBeNull();
  expect(api.navigate).not.toHaveBeenCalled();
});
