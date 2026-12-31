// @vitest-environment happy-dom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { VisitGuide } from "./VisitGuide";

const time = vi.hoisted(() => ({ regional: false }));
vi.mock("@/season27/web", () => ({ usePeriod: () => time }));
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});
it("keeps the guide off the countdown screen and cycles through nine checks after midnight", () => {
  const render = () => act(() => root.render(<VisitGuide />));
  const tip = () => document.querySelector("#guide-tip strong")?.textContent;
  const button = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!;
  render();
  expect(document.querySelector("#visit-guide")).toBeNull();
  time.regional = true;
  render();
  const checks = new Set();
  for (let i = 0; i < 9; i++) {
    expect(button('.visit-spot[aria-pressed="true"]').getAttribute("aria-label")).toBe(tip());
    checks.add(tip());
    act(() => button(".visit-next").click());
  }
  expect(checks.size).toBe(9);
  expect(tip()).toBe("Furniture");
  act(() => button(".visit-tabs button:nth-child(2)").click());
  act(() => button('[aria-label="Water"]').click());
  expect(tip()).toBe("Water");
  act(() => button(".visit-next").click());
  expect(tip()).toBe("House rules");
});
