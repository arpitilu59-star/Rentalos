// @vitest-environment happy-dom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Season } from "./web";
import { GATE, LAUNCH } from "./timeline";
import { clock } from "./clock";

const route = vi.hoisted(() => ({
  location: { pathname: "/" },
  matches: [] as { routeId: string }[],
}));
vi.mock("@tanstack/react-router", () => ({
  useRouterState: ({ select }: { select: (s: typeof route) => unknown }) => select(route),
}));
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(clock, "sync").mockResolvedValue();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  Object.defineProperty(document, "hidden", { configurable: true, value: false });
  route.location.pathname = "/";
  route.matches = [];
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
  act(() => root.unmount());
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});
const render = () =>
  act(() => {
    root.render(
      <Season>
        <button>Test</button>
      </Season>,
    );
  });
const find = (sel: string) => document.querySelector(sel);
it("replaces the timer with a five-minute curtain, cuts the ribbon and restores the home page", () => {
  vi.setSystemTime(GATE - 1000);
  render();
  expect(find(".ros-bomb strong")?.textContent).toBe("00:00:05:01");
  act(() => {
    vi.advanceTimersByTime(1000);
  });
  expect(find("dialog[open] .ros-time strong")?.textContent).toBe("05:00");
  expect(find(".ros-wish")).toBeNull();
  act(() => {
    vi.advanceTimersByTime(LAUNCH - GATE - 5000);
  });
  expect(find(".ros-time strong")?.textContent).toBe("00:05");
  expect(find(".ros-snips")).toBeTruthy();
  act(() => {
    vi.advanceTimersByTime(5000);
  });
  expect(find("dialog")).toBeNull();
  expect(find(".reveal27 .ros-wish")?.textContent).toContain("2027");
  expect(document.documentElement.dataset.rosHomes).toBe("on");
  act(() => {
    vi.advanceTimersByTime(6300);
  });
  expect(find(".ros-stage")).toBeNull();
  expect(document.body.style.overflow).not.toBe("hidden");
});
it.each([
  ["/rentdesk", true],
  ["/tenant/example/", false],
  ["/myr/profile", false],
] as const)("keeps %s usable with light snow through midnight", (path, owner) => {
  vi.setSystemTime(GATE);
  route.location.pathname = path;
  if (owner) route.matches = [{ routeId: "/_authenticated" }];
  render();
  expect(find("canvas.ros-weather")).toBeTruthy();
  expect(find(".ros-gate")).toBeNull();
  act(() => {
    vi.advanceTimersByTime(LAUNCH - GATE);
  });
  expect(find(".ros-stage")).toBeNull();
  expect(find("canvas.ros-weather")).toBeTruthy();
  expect(document.documentElement.dataset.rosWinter).toBeUndefined();
  expect(document.documentElement.dataset.rosWorkspace).toBe("night");
  act(() => {
    vi.advanceTimersByTime(6 * 3600000);
  });
  expect(document.documentElement.dataset.rosWorkspace).toBe("day");
  act(() => {
    window.localStorage.setItem("theme", "dark");
    window.dispatchEvent(new Event("rentalos-theme"));
  });
  expect(document.documentElement.dataset.rosWorkspace).toBe("night");
  window.localStorage.removeItem("theme");
  route.location.pathname = "/tenant/login";
  render();
  expect(document.documentElement.dataset.rosWorkspace).toBeUndefined();
  expect(find("canvas.ros-weather")).toBeNull();
});
