import { afterEach, expect, it, vi } from "vitest";
import { tenantAccessApi, dispatchTenantAccess } from "../tenant-access.server";
import { reviewInviteTemplate } from "../template-setup.server";
const mock = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("../db", () => ({ getAdmin: async () => mock }));
const post = (data: object) =>
  tenantAccessApi(
    new Request("https://localhost/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data),
    }),
    "owner",
    "queue",
  );
const body = { requested: true, snapshots: ["a".repeat(64)] };
afterEach(() => {
  mock.rpc.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});
it("rejects replacement numbers, missing consent, and caller-selected owners", async () => {
  for (const invalid of [
    { ...body, phone: "000" },
    { ...body, actor: "other" },
    { ...body, requested: false },
    { ...body, snapshots: [] },
  ]) {
    expect((await post(invalid)).status).toBe(400);
  }
  expect(mock.rpc).not.toHaveBeenCalled();
});
it("never queues or dispatches when unavailable", async () => {
  vi.stubEnv("VERCEL_ENV", "preview");
  mock.rpc.mockResolvedValue({ data: { rows: [] } });
  expect((await post(body)).status).toBe(409);
  expect(await dispatchTenantAccess()).toBe(0);
  expect(mock.rpc).toHaveBeenCalledOnce();
  expect(mock.rpc.mock.calls[0][1]._op).toBe("list");
});
it("submits only a fixed portal template for review, never a recipient or signup token", async () => {
  vi.stubEnv("META_WHATSAPP_WABA_ID", "1000");
  vi.stubEnv("META_WHATSAPP_ACCESS_TOKEN", "test");
  const graph = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ data: [] }))
    .mockResolvedValueOnce(Response.json({ status: "PENDING" }));
  vi.stubGlobal("fetch", graph);
  expect(await reviewInviteTemplate(true, true)).toEqual({ rentalos_tenant_access_v1: "PENDING" });
  expect(graph.mock.calls[1][0]).toMatch(/1000\/message_templates$/);
  const template = JSON.parse(graph.mock.calls[1][1].body);
  expect(template.components[1].buttons[0].url).toBe("https://www.rentalos.in/tenant-access.html");
  expect(template).not.toHaveProperty("to");
});
it("uses only a claimed assignment with the business sender, reports uncertainty on timeout", async () => {
  for (const [key, val] of Object.entries({
    VERCEL_ENV: "production",
    RENTALOS_PG_INVITES_ENABLED: "true",
    META_WHATSAPP_WABA_ID: "1000",
    META_WHATSAPP_ACCESS_TOKEN: "test",
    META_WHATSAPP_PHONE_NUMBER_ID: "2000",
    META_APP_SECRET: "test",
  }))
    vi.stubEnv(key, val);
  const graph = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        data: [
          {
            name: "rentalos_tenant_access_v1",
            category: "UTILITY",
            language: "hi",
            status: "APPROVED",
            components: [{type: "BUTTONS", buttons: [
              {type: "URL", url: "https://www.rentalos.in/tenant-access.html"},
              {type: "QUICK_REPLY"}
            ]}],
          },
        ],
      }),
    )
    .mockRejectedValueOnce(Error("timeout"));
  vi.stubGlobal("fetch", graph);
  mock.rpc.mockImplementation(async (_, args) => ({
    data:
      args._op === "take"
        ? mock.rpc.mock.calls.length === 3
          ? { job: "job1", phone: "+919888888804" }
          : null
        : { rows: [], queued: args._op === "queue" ? 1 : 0 },
  }));
  expect((await post(body)).status).toBe(200);
  expect(graph).toHaveBeenCalledTimes(2);
  expect(graph.mock.calls[1][0]).toMatch(/2000\/messages$/);
  expect(JSON.parse(graph.mock.calls[1][1].body)).toMatchObject({
    to: "919888888804",
    biz_opaque_callback_data: "access:job1",
    template: { name: "rentalos_tenant_access_v1" },
  });
  expect(mock.rpc).toHaveBeenCalledWith(
    "tenant_access_invites",
    expect.objectContaining({
      _op: "result",
      _data: expect.objectContaining({ stage: "unknown" }),
    }),
  );
});
