// @vitest-environment happy-dom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { it, expect, vi, afterEach } from "vitest";
import { FeatureStack } from "./FeatureStack";
const motion = vi.hoisted(() => ({ off: false }));
vi.mock("./CardMotion", () => ({ useCardMotion: () => motion.off }));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  motion.off = false;
});
it("keeps adjacent headings in view and lets an oversized panel scroll normally", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("innerHeight", 680);
  vi.stubGlobal("innerWidth", 1100);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return Number(this.dataset.height || 100);
  });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    return new DOMRect(0, 0, 300, this.tagName === "H2" ? 32 : 100);
  });
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  const render = () =>
    act(() =>
      root.render(
        <FeatureStack enabled summary="House">
          {[310, 130, 990, 130, 120].map((h, i) => (
            <section data-height={h} key={i}>
              <h2>Panel {i}</h2>
            </section>
          ))}
        </FeatureStack>,
      ),
    );
  render();
  const cards = Array.from(document.querySelectorAll("section"));
  expect(cards.map((c) => c.dataset.pinned)).toEqual(["true", "true", "false", "true", "true"]);
  expect(cards.map((c) => c.style.getPropertyValue("--r-offset"))).toEqual([
    "0px",
    "41px",
    "82px",
    "0px",
    "41px",
  ]);
  motion.off = true;
  render();
  expect(cards.every((c) => c.dataset.pinned === "false")).toBe(true);
  act(() => root.unmount());
});
