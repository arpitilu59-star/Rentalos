import { describe, expect, it, vi } from "vitest";
import { failureResponse, normalizeFailure } from "../server-errors";

const action = new Request("https://example.test/settings", {
  method: "POST",
  headers: { "x-tsr-serverFn": "true" },
});

describe("client and document errors", () => {
  it("gives stale clients short text they can display without HTML or internals", async () => {
    for (const req of [action, new Request("https://example.test/_server/obsolete")]) {
      const result = await normalizeFailure(
        req,
        new Response("<html>internal</html>", {
          status: 404,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        }),
      );
      expect(result.status).toBe(404);
      expect(result.headers.get("content-type")).toContain("text/plain");
      expect(result.headers.get("cache-control")).toBe("no-store");
      const message = await result.text();
      expect(message).toContain("Refresh");
      expect(message).not.toMatch(/internal|<|>/);
    }
  });
  it("returns a failed text response when h3 catches an obsolete server function", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await normalizeFailure(
        action,
        Response.json({ unhandled: true, message: "HTTPError", status: 500 }, { status: 500 }),
      );
      expect(response.ok).toBe(false);
      expect(response.headers.get("content-type")).toContain("text/plain");
      expect(await response.text()).toContain("Refresh");
    } finally {
      error.mockRestore();
    }
  });
  it("preserves typed action results and normal HTML pages", async () => {
    const typed = Response.json({ error: "expected" }, { status: 500 });
    expect(await normalizeFailure(action, typed)).toBe(typed);
    expect(await typed.json()).toEqual({ error: "expected" });
    const page = new Request("https://example.test/settings");
    expect(await failureResponse(page).text()).toContain("<!doctype html>");
    const html = new Response("content", { headers: { "Content-Type": "text/html" } });
    expect(await normalizeFailure(page, html)).toBe(html);
  });
  it("keeps API failures as JSON regardless of the page error template", async () => {
    const response = failureResponse(
      new Request("https://example.test/api/app/whatsapp-link/status"),
    );
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: expect.any(String) });
  });
});
