import { afterEach, describe, expect, it, vi } from "vitest";
import { passwordGrantFetch as web } from "../password-fetch";
import { passwordGrantFetch as tenant } from "../../../mobile/src/lib/password-fetch";
import { passwordGrantFetch as partner } from "../../../landlord/src/lib/password-fetch";
import { handlePasswordSignin } from "../password-signin.server";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("../whatsapp/db", () => ({ getAdmin: async () => ({ rpc }) }));
const project = "https://qa.example.test";
const base = "https://www.example.test";
const passwordBody = JSON.stringify({ email: "qa@example.test", password: "local test only" });
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  rpc.mockReset();
});

describe.each([["tenant", tenant], ["partner", partner], ["web", web]] as const)("%s password flow", (_, client) => {
  it("routes password grants through the account limit without copying the provider headers", async () => {
    const fetch = vi.fn(async () => Response.json({}));
    vi.stubGlobal("fetch", fetch);
    await client(project, base)(new Request(project + "/auth/v1/token?grant_type=password", {
      method: "POST", headers: { apikey: "public-test" }, body: passwordBody,
    }));
    expect(fetch).toHaveBeenCalledWith(base + "/api/auth/password", expect.objectContaining({
      method: "POST", body: passwordBody, headers: { "content-type": "application/json" },
    }));
  });

  it("keeps refresh, OTP and unrelated origins out of the password counter", async () => {
    const fetch = vi.fn(async () => Response.json({}));
    vi.stubGlobal("fetch", fetch);
    for (const url of [project+"/auth/v1/token?grant_type=refresh_token", project+"/auth/v1/verify", base+"/auth/v1/token?grant_type=password"]) {
      await client(project, base)(url);
      expect(fetch).toHaveBeenLastCalledWith(url, undefined);
    }
  });
});

it("blocks a locked account before provider verification and fails closed if the guard is unavailable", async () => {
  vi.stubEnv("SUPABASE_URL", project);
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "test-only");
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const send = () => handlePasswordSignin(new Request(base + "/api/auth/password", {
    method: "POST", headers: { "content-type": "application/json" }, body: passwordBody,
  }));
  rpc.mockResolvedValueOnce({ data: false }).mockResolvedValueOnce({ error: new Error("offline") });
  const denied = await send();
  expect(denied.status).toBe(400);
  expect(await denied.json()).toMatchObject({ error_code: "invalid_credentials" });
  expect(denied.headers.get("cache-control")).toBe("no-store");
  expect((await send()).status).toBe(503);
  expect(fetch).not.toHaveBeenCalled();
});
