import { describe, it, expect, vi, beforeEach } from "vitest";
import { createHmac } from "node:crypto";

const state = {
  inserts: [] as unknown[],
  dupe: false,
  pairResult: "none",
  link: { user_id: "u1", verified:true,opted_in:true,chat_role:"tenant",chat_started_at:"2026-01-01" } as unknown,
};
vi.mock("../profile-link.server",()=>({chatRoles:async()=>["tenant"]}));
vi.mock("../db", () => ({
  getAdmin: async () => ({
    rpc:async()=>({data:state.pairResult,error:null}),
    from: (t: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: t === "whatsapp_links" ? state.link : null,
            error: null,
          }),
        }),
        in: () => ({ eq: async () => ({ data: [], error: null }) }),
      }),
      insert: async (row: unknown) => {
        state.inserts.push(row);
        return { error: state.dupe ? { code: "23505", message: "dup" } : null };
      },
      update: () => {const chain={eq:()=>chain,error:null};return chain;},
    }),
  }),
}));
const readReceipt = vi.fn(async (_id: string) => true);
const sendText = vi.fn(async () => ({ ok: true, id: "m", mocked: true }));
vi.mock("../meta-client", async (orig) => ({
  ...(await orig<typeof import("../meta-client")>()),
  markIncomingRead: (id: string) => readReceipt(id),
  sendTextMessage: (...a: unknown[]) => (sendText as never as (...x: unknown[]) => unknown)(...a),
}));

import { handleWebhookVerify, handleWebhookEvent } from "../webhook";

const payload = (msg: object) =>
  JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{ changes: [{ value: { metadata: { phone_number_id: "1" }, messages: [msg] } }] }],
  });
const req = (body: string, headers: Record<string, string> = {
  "x-hub-signature-256": "sha256=" + createHmac("sha256", "s").update(body).digest("hex"),
}) =>
  new Request("https://x/api/whatsapp/webhook", { method: "POST", body, headers });

beforeEach(() => {
  state.inserts = [];
  state.dupe = false;
  state.pairResult="none";
  sendText.mockClear();
  readReceipt.mockClear();
  process.env.META_APP_SECRET = "s";
  delete process.env.META_WHATSAPP_ACCESS_TOKEN;
  process.env.META_WHATSAPP_PHONE_NUMBER_ID = "1";
  process.env.META_WHATSAPP_VERIFY_TOKEN = "tok";
});

describe("verify", () => {
  const u = (q: string) => new URL("https://x/api/whatsapp/webhook?" + q);
  it("echoes challenge on match, 403 on mismatch, 500 when unset", async () => {
    const ok = handleWebhookVerify(u("hub.mode=subscribe&hub.verify_token=tok&hub.challenge=123"));
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("123");
    expect(
      handleWebhookVerify(u("hub.mode=subscribe&hub.verify_token=no&hub.challenge=1")).status,
    ).toBe(403);
    delete process.env.META_WHATSAPP_VERIFY_TOKEN;
    expect(
      handleWebhookVerify(u("hub.mode=subscribe&hub.verify_token=&hub.challenge=1")).status,
    ).toBe(500);
  });
});

describe("events", () => {
  it("malformed JSON and foreign objects -> 200 ignored", async () => {
    expect((await handleWebhookEvent(req("{nope"))).status).toBe(200);
    expect((await handleWebhookEvent(req('{"object":"page"}'))).status).toBe(200);
    expect(state.inserts).toHaveLength(0);
  });
  it("signature enforced when secret set", async () => {
    process.env.META_APP_SECRET = "s";
    const body = payload({ id: "w1", from: "919876543210", type: "text", text: { body: "help" } });
    expect((await handleWebhookEvent(req(body, {}))).status).toBe(401);
    expect(
      (
        await handleWebhookEvent(
          req(body, {
            "x-hub-signature-256": "sha256=" + createHmac("sha256", "s").update(body).digest("hex"),
          }),
        )
      ).status,
    ).toBe(200);
    expect(sendText).toHaveBeenCalledTimes(1);
  });
  it("fails closed when live creds set but no app secret", async () => {
    delete process.env.META_APP_SECRET;
    process.env.META_WHATSAPP_ACCESS_TOKEN = "a";
    process.env.META_WHATSAPP_PHONE_NUMBER_ID = "1";
    expect(
      (await handleWebhookEvent(req(payload({ id: "w", from: "1", type: "text" })))).status,
    ).toBe(503);
    expect(state.inserts).toHaveLength(0);
  });
  it("ignores callbacks for the separate OTP sender", async () => {
    process.env.META_WHATSAPP_PHONE_NUMBER_ID = "automation";
    await handleWebhookEvent(req(payload({ id: "id", from: "919000000000", type: "text" })));
    expect(state.inserts).toHaveLength(0);
    expect(sendText).not.toHaveBeenCalled();
  });
  it("sends one public getting-started reply for a signed greeting without disclosing account data", async () => {
    const original = state.link;
    try {
      state.link = null;
      const message = (body:string) => req(payload({id:"onboarding",from:"919000000111",type:"text",text:{body}}));
      await handleWebhookEvent(message("mera rent kitna hai"));
      expect(sendText).toHaveBeenCalledWith("+919000000111",expect.stringContaining("downloads/tenant.apk"));
      expect(sendText.mock.calls[0]).not.toContain("₹");
      state.inserts=[];sendText.mockClear();
      await handleWebhookEvent(message("Hi"));
      expect(sendText).toHaveBeenCalledWith("+919000000111", expect.stringContaining("Verify with WhatsApp"));
      expect(state.inserts).toEqual([expect.objectContaining({event_type:"inbound:onboarding"})]);
      state.dupe=true;
      await handleWebhookEvent(message("Hi"));
      expect(sendText).toHaveBeenCalledTimes(1);
    } finally { state.link = original; }
  });
  it("duplicate delivery is replied to only once", async () => {
    state.dupe = true;
    await handleWebhookEvent(
      req(payload({ id: "w1", from: "919876543210", type: "text", text: { body: "help" } })),
    );
    expect(sendText).not.toHaveBeenCalled();
  });
  it("unsupported type gets a safe reply; unverified number gets nothing", async () => {
    await handleWebhookEvent(req(payload({ id: "w2", from: "919876543210", type: "image" })));
    expect(sendText).toHaveBeenCalledTimes(1);
    sendText.mockClear();
    state.link = { user_id: "u1", verified: false, opted_in: true };
    await handleWebhookEvent(
      req(payload({ id: "w3", from: "919876543210", type: "text", text: { body: "help" } })),
    );
    expect(sendText).not.toHaveBeenCalled();
    state.link = { user_id: "u1", verified:true,opted_in:true,chat_role:"tenant",chat_started_at:"2026-01-01" };
  });
  it("opted-out user: logged but no reply", async () => {
    state.link = { user_id: "u1", verified: true, opted_in: false };
    await handleWebhookEvent(
      req(payload({ id: "w4", from: "919876543210", type: "text", text: { body: "help" } })),
    );
    expect(state.inserts).toHaveLength(1);
    expect(sendText).not.toHaveBeenCalled();
    state.link = { user_id: "u1", verified:true,opted_in:true,chat_role:"tenant",chat_started_at:"2026-01-01" };
  });
});

it("ignores a correctly signed event for a different business account even with the same sender ID",async()=>{
  vi.stubEnv("META_WHATSAPP_WABA_ID","expected");
  try{
    const body=JSON.parse(payload({from:"919000000111",id:"m1",type:"text",text:{body:"hello"}}));
    body.entry[0].id="unrelated";
    await handleWebhookEvent(req(JSON.stringify(body)));
    expect(state.inserts).toHaveLength(0);
    expect(sendText).not.toHaveBeenCalled();
  } finally {vi.unstubAllEnvs()}
});

it("accepts START after the app link, and explains mismatches without a second welcome",async()=>{
  const original=state.link;
  try{
    state.link=null;
    const start=(id:string)=>req(payload({id,from:"919000000013",type:"text",timestamp:"1797773105",text:{body:"START"}}));
    await handleWebhookEvent(start("not-linked"));
    expect(sendText).toHaveBeenCalledWith("+919000000013",expect.stringContaining("last digits 13"));
    expect(sendText).not.toHaveBeenCalledWith(expect.anything(),expect.stringContaining("Welcome"));
    sendText.mockClear();
    state.link={user_id:"unverified",verified:false};
    await handleWebhookEvent(start("incomplete"));
    expect(sendText).toHaveBeenCalledWith("+919000000013",expect.stringContaining("last digits 13"));
    sendText.mockClear();
    state.pairResult="landlord";
    await handleWebhookEvent(start("matching"));
    expect(sendText).toHaveBeenCalledWith("+919000000013",expect.stringContaining("Partner chat chalu"));
    expect(sendText).toHaveBeenCalledTimes(1);
  }finally{state.link=original}
});
it("only acknowledges trusted inbound messages and tolerates receipt failure", async () => {
  const raw = payload({from:"919876543210", id:"wamid.42", type:"text", text:{body:"Hi"}});
  await handleWebhookEvent(req(raw, {}));
  await handleWebhookEvent(req(raw.replace('"phone_number_id":"1"', '"phone_number_id":"2"')));
  expect(readReceipt).not.toHaveBeenCalled();
  readReceipt.mockResolvedValueOnce(false);
  expect((await handleWebhookEvent(req(raw))).status).toBe(200);
  expect(readReceipt).toHaveBeenCalledExactlyOnceWith("wamid.42");
});
