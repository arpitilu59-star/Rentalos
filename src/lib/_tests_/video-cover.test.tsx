// @vitest-environment happy-dom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
const calls = vi.hoisted(() => ({ id: vi.fn(), url: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("../live-feed.functions", () => ({
  getCoverVideoId: calls.id,
  getVerifiedVideoUrl: calls.url,
}));
import { LiveFeedCover } from "../../components/LiveFeedCover";

let root: Root, container: HTMLDivElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  vi.stubGlobal("IntersectionObserver", undefined);
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  calls.id.mockReset().mockResolvedValue({ id: "video-one" });
  calls.url
    .mockReset()
    .mockResolvedValue({ url: "/full.mp4", previewUrl: "/preview.mp4", posterUrl: "/poster.jpg" });
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it("uses the small preview on cards and keeps the retry player mounted after errors", async () => {
  await act(async () => root.render(<LiveFeedCover target={{ kind: "room", id: "one" }} />));
  expect(container.querySelector("video")?.getAttribute("src")).toBe("/preview.mp4");
  await act(async () => container.querySelector("video")!.dispatchEvent(new Event("error")));
  await act(async () => container.querySelector("video")!.dispatchEvent(new Event("error")));
  expect(container.textContent).toContain("Try again");
  expect(container.textContent).not.toContain("Video coming soon");
});
it("does not show the previous room's video when the next room lookup fails", async () => {
  await act(async () =>
    root.render(<LiveFeedCover target={{ kind: "room", id: "one" }} mode="full" />),
  );
  expect(container.querySelector("video")?.getAttribute("src")).toBe("/full.mp4");
  calls.id.mockRejectedValueOnce(new Error("offline"));
  await act(async () =>
    root.render(<LiveFeedCover target={{ kind: "room", id: "two" }} mode="full" />),
  );
  expect(container.querySelector("video")).toBeNull();
  expect(container.textContent).toContain("Could not load");
});
it("rechecks an initially missing upload on focus instead of caching null forever", async () => {
  calls.id.mockResolvedValueOnce({ id: null });
  await act(async () => root.render(<LiveFeedCover target={{ kind: "room", id: "one" }} />));
  expect(container.querySelector("video")).toBeNull();
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(container.querySelector("video")?.getAttribute("src")).toBe("/preview.mp4");
});
it("preserves the player and playback position when the same recording is re-signed on focus", async () => {
  await act(async () =>
    root.render(<LiveFeedCover target={{ kind: "room", id: "one" }} mode="full" />),
  );
  const player = container.querySelector("video")!;
  player.currentTime = 8;
  calls.url.mockResolvedValueOnce({
    url: "/full.mp4?new-signature",
    previewUrl: "/preview.mp4?new-signature",
    posterUrl: "/poster.jpg",
  });
  await act(async () => window.dispatchEvent(new Event("focus")));
  expect(container.querySelector("video")).toBe(player);
  expect(player.currentTime).toBe(8);
  expect(player.getAttribute("src")).toBe("/full.mp4");
});

it("plays the signed preview from the first response without a second network call",async()=>{
  calls.id.mockResolvedValue({id:"video-one",assets:{url:"/full.mp4",previewUrl:"/preview.mp4",posterUrl:"/poster.jpg"}});
  await act(async()=>root.render(<LiveFeedCover target={{kind:"room",id:"one"}}/>));
  expect(calls.id).toHaveBeenCalledWith({data:{target:{kind:"room",id:"one"},withAssets:true}});
  expect(calls.url).not.toHaveBeenCalled();
  expect(container.querySelector("video")?.getAttribute("src")).toBe("/preview.mp4");
});

it("warms metadata near the viewport, releases distant previews and reuses recent lookups", async () => {
  const signals: Array<(ratio: number) => void> = [];
  vi.stubGlobal("IntersectionObserver", class {
    constructor(cb: (args: { intersectionRatio: number; isIntersecting: boolean }[]) => void) {
      signals.push(ratio => cb([{ intersectionRatio: ratio, isIntersecting: ratio > 0 }]));
    }
    observe() {}
    disconnect() {}
  });
  await act(async () => root.render(<LiveFeedCover priority target={{ kind: "room", id: "one" }} fallback="/cover.jpg" />));
  expect(calls.id).not.toHaveBeenCalled();
  expect(container.querySelector("img")?.getAttribute("loading")).toBe("eager");
  await act(async () => { signals[0](1); signals[1](0.12); });
  expect(container.querySelector("video")?.getAttribute("preload")).toBe("metadata");
  await act(async () => signals[1](0.6));
  expect(container.querySelector("video")?.getAttribute("preload")).toBe("auto");
  await act(async () => { signals[1](0); signals[0](0); });
  expect(container.querySelector("video")).toBeNull();
  expect(container.querySelector("img")?.getAttribute("src")).toBe("/poster.jpg");
  await act(async () => signals[0](1));
  expect(calls.id).toHaveBeenCalledTimes(1);
  await act(async () => { window.dispatchEvent(new Event("room-video-updated")); });
  expect(calls.id).toHaveBeenCalledTimes(2);
});

it("only primes a short clip on explicit request and releases it beyond the feed", async () => {
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
  await act(async () => root.render(<LiveFeedCover priority preloadPreview target={{ kind: "room", id: "first" }} />));
  const player = container.querySelector("video");
  expect(player?.getAttribute("src")).toBe("/preview.mp4");
  expect(player?.getAttribute("preload")).toBe("auto");
  expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  await act(async () => window.dispatchEvent(new Event("scroll")));
  expect(container.querySelector("video")).toBeNull();
  expect(container.querySelector("img")?.getAttribute("src")).toBe("/poster.jpg");
});
it("respects data saver when a card requests preloading", async () => {
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("navigator", {connection:new class extends EventTarget { saveData=true; }()});
  await act(async () => root.render(<LiveFeedCover priority preloadPreview target={{ kind: "room", id: "first" }} />));
  expect(calls.id).not.toHaveBeenCalled();
  expect(container.querySelector("video")).toBeNull();
});

it("shows a verified room photo when no video is available", async () => {
  calls.id.mockResolvedValueOnce({id:null, assets:{url:null,previewUrl:null,posterUrl:"/verified.jpg"}});
  await act(async () => root.render(<LiveFeedCover target={{kind:"room",id:"photo"}}/>));
  expect(container.querySelector("img")?.getAttribute("src")).toBe("/verified.jpg");
  expect(container.querySelector("video")).toBeNull();
  expect(calls.url).not.toHaveBeenCalled();
});
it("presents an explicit placeholder for an empty listing without showing other properties", async () => {
  calls.id.mockResolvedValueOnce({id:null});
  await act(async () => root.render(<LiveFeedCover target={{kind:"room",id:"empty"}}/>));
  expect(container.textContent).toContain("No room photos yet");
  expect(container.querySelector("video,img")).toBeNull();
});
it("gets a full walkthrough and its verification date together", async () => {
  const verified=vi.fn();
  calls.id.mockResolvedValueOnce({id:"vid",verifiedAt:"2026-12-01",assets:{url:"/full.mp4",previewUrl:"/clip.mp4",posterUrl:null}});
  await act(async () => root.render(<LiveFeedCover mode="full" target={{kind:"room",id:"verified"}} onVerification={verified}/>));
  expect(verified).toHaveBeenCalledWith("2026-12-01");
  expect(calls.id).toHaveBeenCalledTimes(1);
  expect(calls.url).not.toHaveBeenCalled();
});
