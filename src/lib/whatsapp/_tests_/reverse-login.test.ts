import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { handleReverseLogin } from "../reverse-login.server";
import { handleWebhookEvent } from "../webhook";
const s = vi.hoisted(() => ({
  rpc: vi.fn(),
  password: vi.fn(),
  admin: { generateLink: vi.fn(), getUserById: vi.fn() },
  verifyOtp: vi.fn(),
  question: vi.fn(),
  text: vi.fn(),
  row: vi.fn(),
  update: vi.fn(),
  eq: vi.fn(),
  read: vi.fn(),
}));
vi.mock("../../password-signin.server", () => ({ handlePasswordSignin: s.password }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ auth: { verifyOtp: s.verifyOtp } }),
}));
vi.mock("../db", () => ({
  getAdmin: async () => ({
    auth: { admin: s.admin },
    rpc: s.rpc,
    from: (table: string) => {
      expect(table).toBe("wa_login_attempts");
      const chain = {
        eq: (...v: unknown[]) => {
          s.eq(...v);
          return chain;
        },
        is: () => chain,
        gt: () => chain,
        lte: () => chain,
        select: () => chain,
        maybeSingle: s.row,
      };
      return {
        select: () => chain,
        update: (v: object) => {
          s.update(v);
          return chain;
        },
      };
    },
  }),
}));
vi.mock("../meta-client", () => ({
  isMetaConfigured: () => true,
  sendLoginConfirmation: s.question,
  sendTextMessage: s.text,
  markIncomingRead: s.read,
}));
const phone = "+919999999999",
  email = "qa@rentalos.in",
  origin = "https://www.rentalos.in";
const post = (body: object, site = origin) =>
  handleReverseLogin(
    new Request(origin + "/api/auth/whatsapp/reverse", {
      method: "POST",
      headers: { "content-type": "application/json", origin: site },
      body: JSON.stringify(body),
    }),
  );
const id = randomUUID(),
  user = { id, email, email_confirmed_at: "2026-01-01" },
  session = { access_token: "qa", refresh_token: "qa", extra: "private" };
const step = {
  phone,
  role: "tenant",
  signup: false,
  ref: randomUUID(),
  secret: "1".repeat(64),
  action: "check",
};
const webhook = (msg: object, secret = "signed") => {
  const body = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [
      {
        id: "business",
        changes: [
          {
            value: {
              metadata: { phone_number_id: "1" },
              messages: [
                {
                  id: "incoming",
                  timestamp: String(Math.floor(Date.now() / 1000)),
                  from: phone.slice(1),
                  ...msg,
                },
              ],
            },
          },
        ],
      },
    ],
  });
  return handleWebhookEvent(
    new Request(origin + "/api/whatsapp/webhook", {
      method: "POST",
      headers: {
        "x-hub-signature-256": "sha256=" + createHmac("sha256", secret).update(body).digest("hex"),
      },
      body,
    }),
  );
};
beforeEach(() => {
  vi.resetAllMocks();
  for (const [k, v] of Object.entries({
    META_APP_SECRET: "signed",
    META_WHATSAPP_PHONE_NUMBER_ID: "1",
    META_WHATSAPP_WABA_ID: "business",
    META_WHATSAPP_CHAT_NUMBER: "918888888888",
    SUPABASE_SERVICE_ROLE_KEY: "test",
    SUPABASE_PUBLISHABLE_KEY: "test",
    SUPABASE_URL: origin,
  }))
    vi.stubEnv(k, v);
  s.rpc.mockResolvedValue({ data: true });
  s.row.mockResolvedValue({ data: { ref: "matched" } });
  s.text.mockResolvedValue({ ok: true });
  s.question.mockResolvedValue({ ok: true, mocked: false });
  s.admin.getUserById.mockResolvedValue({ data: { user } });
  s.admin.generateLink.mockResolvedValue({
    data: { user, properties: { hashed_token: "qa-token" } },
  });
  s.verifyOtp.mockResolvedValue({ data: { session, user } });
});
afterEach(() => vi.unstubAllEnvs());
it.each(["tenant", "landlord"])(
  "checks signatures and asks for consent for %s without leaking browser proof",
  async (role) => {
    const r = await post({ action: "start", role, phone, signup: false });
    expect(r.headers.get("cache-control")).toContain("no-store");
    const initial = await r.json();
    const textBody = new URL(initial.url).searchParams.get("text");
    expect(textBody).not.toContain(initial.secret);
    expect(textBody).toContain(initial.ref);
    const msg = { type: "text", text: { body: textBody } };
    expect((await webhook(msg, "wrong")).status).toBe(401);
    await webhook({ ...msg, context: { forwarded: true } });
    await webhook({ ...msg, timestamp: "1234567890" });
    expect(s.update).not.toHaveBeenCalled();
    await webhook(msg);
    expect(s.eq).toHaveBeenCalledWith("portal", role);
    expect(s.eq).toHaveBeenCalledWith("number_hash", s.rpc.mock.calls[0][1]._number);
    expect(s.question).toHaveBeenCalledOnce();
    expect(s.update.mock.calls[0][0]).not.toHaveProperty("confirmed_at");
    const nonce = s.question.mock.calls[0][2];
    await webhook({
      type: "interactive",
      interactive: {
        type: "button_reply",
        button_reply: { id: "wa-login:yes:" + initial.ref + ":" + nonce },
      },
    });
    expect(s.eq).toHaveBeenCalledWith("question", s.update.mock.calls[0][0].question);
    expect(s.update.mock.calls[1][0]).toHaveProperty("confirmed_at");
    expect(s.text).toHaveBeenCalledWith(phone, expect.stringContaining("Return to the RentalOS"));
    const number_hash = s.rpc.mock.calls[0][1]._number;
    s.row
      .mockResolvedValueOnce({ data: null })
      .mockResolvedValueOnce({
        data: {
          number_hash,
          confirmed_at: "now",
          expires_at: new Date(Date.now() + 60000).toISOString(),
        },
      });
    await webhook({ ...msg, id: "repeat" });
    expect(s.text).toHaveBeenLastCalledWith(phone, expect.stringContaining("Already approved"));
    s.row
      .mockResolvedValueOnce({ data: null })
      .mockResolvedValueOnce({ data: { number_hash: "different" } });
    await webhook({ ...msg, id: "mismatch" });
    expect(s.text).toHaveBeenLastCalledWith(phone, expect.stringContaining("same number"));
    s.rpc.mockResolvedValueOnce({ data: false });
    await webhook({
      type: "interactive",
      interactive: {
        type: "button_reply",
        button_reply: { id: "wa-login:yes:" + initial.ref + ":" + nonce },
      },
    });
    expect(s.text).toHaveBeenCalledTimes(3);
    expect(s.verifyOtp).not.toHaveBeenCalled();
  },
);
it("binds signup ticket to the email, number, role and browser secret", async () => {
  const body = { ...step, signup: true, email };
  s.rpc.mockResolvedValueOnce({ data: "waiting" }).mockResolvedValueOnce({ data: "email" });
  expect(await (await post(body)).json()).toEqual({ state: "waiting" });
  const { ticket } = await (await post(body)).json();
  expect(ticket).toHaveLength(64);
  expect(ticket).not.toBe(s.rpc.mock.calls[1][1]._ticket);
  for (const change of [
    { role: "landlord" },
    { phone: "+918999999999" },
    { email: "other@rentalos.in" },
    { secret: "3".repeat(64) },
  ]) {
    s.rpc.mockResolvedValueOnce({ data: "expired" });
    expect((await post({ ...body, ...change })).status).toBe(410);
    expect(s.rpc.mock.calls.at(-1)![1]._proof).not.toBe(s.rpc.mock.calls[0][1]._proof);
  }
  expect(s.verifyOtp).not.toHaveBeenCalled();
});
it("requires an actual confirmed email before completing signup", async () => {
  const body = { ...step, signup: true, email, action: "verify", code: "123456" };
  s.rpc
    .mockResolvedValueOnce({ data: "verify" })
    .mockResolvedValueOnce({ data: "verify" })
    .mockResolvedValueOnce({ data: false })
    .mockResolvedValueOnce({ data: "done" })
    .mockResolvedValueOnce({ data: true });
  s.verifyOtp.mockResolvedValueOnce({
    data: { user: { ...user, email_confirmed_at: null }, session },
  });
  expect((await post(body)).status).toBe(400);
  expect(await (await post(body)).json()).toEqual({
    state: "signedIn",
    session: { access_token: "qa", refresh_token: "qa" },
  });
  expect(s.rpc.mock.calls.at(-2)![1]).toMatchObject({ _uid: id, _action: "finish" });
  expect(s.rpc).toHaveBeenLastCalledWith(
    "wa_login_connect",
    expect.objectContaining({ _uid: id, _portal: step.role, _phone: phone, _ref: step.ref }),
  );
});
it("allows login without a second email only for the resolved verified account", async () => {
  s.rpc.mockImplementation(async (name: string) => ({
    data: name === "wa_login_connect" ? true : id,
  }));
  expect((await (await post(step)).json()).state).toBe("signedIn");
  expect(s.verifyOtp).toHaveBeenCalledWith({ token_hash: "qa-token", type: "email" });
  s.admin.getUserById.mockResolvedValueOnce({
    data: { user: { ...user, factors: [{ status: "verified" }] } },
  });
  expect((await post(step)).status).toBe(403);
  expect(s.admin.generateLink).toHaveBeenCalledOnce();
  s.admin.generateLink.mockResolvedValueOnce({
    data: { user: { id: randomUUID() }, properties: { hashed_token: "other" } },
  });
  expect((await post(step)).status).toBe(403);
  expect(s.verifyOtp).toHaveBeenCalledOnce();
});
it("fails closed on role mismatch, expired requests, throttling and missing production configuration", async () => {
  s.rpc
    .mockResolvedValueOnce({ data: "useEmail" })
    .mockResolvedValueOnce({ data: "expired" })
    .mockResolvedValueOnce({ data: false });
  expect((await post(step)).status).toBe(403);
  expect((await post(step)).status).toBe(410);
  expect((await post({ ...step, action: "start" })).status).toBe(429);
  expect((await post(step, "https://other.invalid")).status).toBe(403);
  expect((await post({ ...step, signup: true })).status).toBe(400);
  expect((await post({ ...step, secret: "wrong" })).status).toBe(400);
  vi.stubEnv("META_APP_SECRET", "");
  expect((await post(step)).status).toBe(503);
  expect(s.admin.generateLink).not.toHaveBeenCalled();
});
it("keeps signup and login policy identical in both standalone Expo builds", () => {
  const source = (file: string) => readFileSync(file, "utf8").replaceAll("\r", "");
  for (const app of ["landlord", "mobile"]) {
    expect(source(app + "/src/lib/use-reverse-login.ts")).toBe(
      source("src/lib/use-reverse-login.ts"),
    );
    expect(source(app + "/app/login.tsx")).not.toContain(".signUp(");
  }
});

it("does not release a session if the confirmed number cannot be connected", async () => {
  s.rpc.mockResolvedValueOnce({ data: id }).mockResolvedValueOnce({ data: false });
  expect((await post(step)).status).toBe(403);
});
it("restricts repeatable Google Play access to the matching registered reviewer and role", async () => {
  const req = { email, password: "test-password", action: "review", role: "tenant" };
  s.rpc.mockResolvedValueOnce({ data: null });
  expect((await post(req)).status).toBe(403);
  expect(s.password).not.toHaveBeenCalled();
  s.rpc.mockResolvedValueOnce({ data: id }).mockResolvedValueOnce({ data: id });
  s.password
    .mockResolvedValueOnce(Response.json({ ...session, user: { id: randomUUID() } }))
    .mockResolvedValueOnce(Response.json({ ...session, user }));
  expect((await post(req)).status).toBe(403);
  expect((await (await post(req)).json()).state).toBe("signedIn");
  expect(s.rpc).toHaveBeenCalledWith("wa_play_reviewer", { _email: email, _role: "tenant" });
});

it("stops unknown login before returning a WhatsApp URL without blocking signup", async () => {
  s.rpc.mockResolvedValueOnce({ data: true }).mockResolvedValueOnce({ data: false });
  const start = { action: "start", role: "tenant", phone, signup: false };
  expect(await (await post(start)).json()).toEqual({ state: "notFound" });
  expect((await (await post({ ...start, signup: true, email })).json()).url).toMatch(
    /^https:\/\/wa.me/,
  );
});
it("offers password creation only after both proofs for a passwordless user", async () => {
  for (const data of ["verify", true, "done", true]) s.rpc.mockResolvedValueOnce({ data });
  const result = await post({ ...step, action: "verify", email, signup: true, code: "12345678" });
  expect((await result.json()).needsPassword).toBe(true);
});
