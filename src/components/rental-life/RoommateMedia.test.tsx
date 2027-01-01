// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"handleDisabledFileLoadingAsSuccess":true}}
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { RoommateMedia } from "./RoommateMedia";

const script = 'script[src="/rental-life/roommate/roommate.js"]';

afterEach(() => {
  document.querySelectorAll(script).forEach((node) => node.remove());
  document.body.replaceChildren();
  delete document.documentElement.dataset.motion;
  vi.unstubAllGlobals();
});

it("keeps the original accessible photo for SSR and failed upgrades", () => {
  const html = renderToStaticMarkup(<RoommateMedia />);
  expect(html).toContain("Friends spending time together");
  expect(html).toContain("picture friends");
  expect(html).not.toContain("<script");
});

it("loads one deferred classic script on remount and respects the site motion setting", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  document.documentElement.dataset.motion = "off";
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  try {
    for (const key of ["a", "b"]) {
      act(() => root.render(<RoommateMedia key={key} />));
      expect(document.querySelectorAll(script)).toHaveLength(1);
      expect(document.querySelector("ros-roommate-card")?.getAttribute("motion")).toBe("off");
    }
    const loader = document.querySelector<HTMLScriptElement>(script)!;
    expect(loader.type).not.toBe("module");
    expect(loader.defer).toBe(true);
    loader.dispatchEvent(new Event("error"));
    expect(document.querySelector(script)).toBeNull();
    expect(document.querySelector("ros-roommate-card .friends")).toBeTruthy();
    act(() => root.render(<RoommateMedia key="retry" />));
    expect(document.querySelectorAll(script)).toHaveLength(1);
  } finally {
    act(() => root.unmount());
  }
});
