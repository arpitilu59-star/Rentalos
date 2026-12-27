import { afterEach, expect, test, vi } from "vitest";
import { readFileSync } from "node:fs";
import { joinLanding } from "../pg-landing.server";
import { pgApi, dispatchPg } from "../pg-invites.server";
import { handleWebhookEvent } from "../whatsapp/webhook";
import { phoneChannel, phoneLoginReady, handlePhoneHook } from "../whatsapp/phone-auth.server";
const mock = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("../whatsapp/db", () => ({ getAdmin: async () => mock }));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  mock.rpc.mockReset();
});
test("PG preview is inert and has no phone, personal URL or tracking", async () => {
  const page = joinLanding("/join/");
  expect(page.headers.get("referrer-policy")).toBe("no-referrer");
  expect(page.headers.get("cache-control")).toContain("no-store");
  const html = await page.text();
  expect(html).toContain("in.rentalos.app");
  expect(html).toContain("https://www.rentalos.in/test");
  expect(html).not.toContain("downloads/tenant.apk");
  expect(html).toContain("1.5.8");
  expect(joinLanding("/join/private-value").status).toBe(404);
  const links = JSON.parse(readFileSync("public/.well-known/assetlinks.json", "utf8"));
  expect(links).toHaveLength(1);
  expect(links[0].target.package_name).toBe("in.rentalos.app");
  expect(links[0].target.sha256_cert_fingerprints).toHaveLength(2);
  expect(mock.rpc).not.toHaveBeenCalled();
});
test("authenticated recovery ignores supplied identity, phone and forwarded URL", async () => {
  vi.stubEnv("RENTALOS_PG_INVITES_ENABLED", "true");
  mock.rpc.mockResolvedValue({ data: { verified: false, invites: [] } });
  const res = await pgApi(
    new Request("https://localhost/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ actor: "fake", phone: "bad", url: "copied" }),
    }),
    "actor",
    "pending",
  );
  expect(res.status).toBe(200);
  expect(mock.rpc).toHaveBeenCalledWith("pg_resident", {
    _actor: "actor",
    _op: "pending",
    _data: {},
  });
});
test("local fake worker never sends, never stores raw tokens and honours a page limit", async () => {
  vi.stubEnv("RENTALOS_PG_INVITES_ENABLED", "true");
  vi.stubEnv("RENTALOS_PG_PROVIDER", "fake");
  vi.stubEnv("VERCEL_ENV", "");
  const net = vi.fn();
  vi.stubGlobal("fetch", net);
  mock.rpc.mockResolvedValue({ data: { job: "fixture" } });
  expect(await dispatchPg(2)).toBe(2);
  const calls = mock.rpc.mock.calls;
  expect(calls[0][1]._data).toEqual({ digest: expect.stringMatching(/^[0-9a-f]{64}$/) });
  expect(calls[0][1]._data.digest).not.toBe(calls[2][1]._data.digest);
  expect(calls[1][1]._data.stage).toBe("simulated");
  expect(net).not.toHaveBeenCalled();
  vi.stubEnv("VERCEL_ENV", "production");
  expect(await dispatchPg()).toBe(0);
});
test("unsigned webhook cannot revoke an invitation", async () => {
  vi.stubEnv("RENTALOS_PG_INVITES_ENABLED", "true");
  vi.stubEnv("META_APP_SECRET", "test-fixture");
  vi.stubEnv("META_WHATSAPP_PHONE_NUMBER_ID", "fixture");
  const res = await handleWebhookEvent(
    new Request("https://localhost/", {
      method: "POST",
      body: '{"object":"whatsapp_business_account"}',
    }),
  );
  expect(res.status).toBe(401);
  expect(mock.rpc).not.toHaveBeenCalled();
});
test("alternate WhatsApp mode requires explicit provider readiness and cannot invoke the Meta hook", async () => {
  vi.stubEnv("RENTALOS_OTP_PROVIDER", "supabase_twilio");
  vi.stubEnv("WHATSAPP_PHONE_LOGIN_ENABLED", "true");
  vi.stubEnv("RENTALOS_TWILIO_WHATSAPP_READY", "false");
  expect(phoneLoginReady()).toBe(false);
  vi.stubEnv("RENTALOS_TWILIO_WHATSAPP_READY", "true");
  expect(phoneChannel()).toBe("whatsapp");
  expect(phoneLoginReady()).toBe(true);
  expect(
    (await handlePhoneHook(new Request("https://localhost/", { method: "POST" }))).status,
  ).toBe(503);
});
