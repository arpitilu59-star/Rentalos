// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"handleDisabledFileLoadingAsSuccess":true}}
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { RentalJourney } from "./RentalJourney";

const stages = Array.from(
  { length: 8 },
  (_, i) => ["Heading", "Description", "Open", "#step-" + i] as const,
);

afterEach(() => {
  delete window.RentalOSJourney;
  delete document.documentElement.dataset.motion;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("renders every stage link even when the script or its images fail", () => {
  const html = renderToStaticMarkup(<RentalJourney stages={stages} />);
  expect(html.match(/class="rj-tab"/g)).toHaveLength(8);
  expect(html.match(/type="button"/g)).toHaveLength(8);
  for (const [, , , href] of stages) expect(html).toContain('href="' + href + '"');
  expect(html).toContain("frames/discover.webp");
  expect(html).not.toMatch(/orbit-|\.mp4|\.glb/);
});

it("mounts once on late load, follows motion settings and cleans up on navigation", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  document.documentElement.dataset.motion = "off";
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  const destroy = vi.fn();
  const mount = vi.fn(() => ({ destroy }));
  try {
    act(() => root.render(<RentalJourney key="first" stages={stages} />));
    window.RentalOSJourney = { mount };
    const ready = () => document.dispatchEvent(new Event("rentalos-journey-ready"));
    ready();
    ready();
    expect(mount).toHaveBeenCalledTimes(1);
    expect(document.querySelector("[data-ros-journey]")?.getAttribute("data-motion")).toBe("off");
    act(() => root.render(<RentalJourney key="next" stages={stages} />));
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(mount).toHaveBeenCalledTimes(2);
  } finally {
    act(() => root.unmount());
  }
  document.dispatchEvent(new Event("rentalos-journey-ready"));
  expect(mount).toHaveBeenCalledTimes(2);
  expect(destroy).toHaveBeenCalledTimes(2);
});
