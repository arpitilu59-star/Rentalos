import { it, expect, vi, beforeEach, afterEach } from "vitest";
import { adminChallenge } from "../admin-session.server";
const m = vi.hoisted(() => ({ rpc: vi.fn(), mail: vi.fn(), get: vi.fn() }));
vi.mock("../whatsapp/db", () => ({
  getAdmin: async () => ({ rpc: m.rpc, auth: { admin: { getUserById: m.get } } }),
}));
vi.mock("../account-care.server", () => ({ sendSecurityMail: m.mail }));
const email = "admin@example.invalid",
  ctx = { userId: "qa", claims: { email, session_id: "session-a" } };
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("REQUEST_HASH_SECRET", "fake-test-key");
  m.get.mockResolvedValue({ data: { user: { email, email_confirmed_at: "yes" } } });
  m.rpc.mockImplementation(async (_name: string, { _op }: { _op: string }) => ({
    data: _op === "status" ? "request" : _op === "delivered" ? "email" : _op,
  }));
});
afterEach(() => vi.unstubAllEnvs());
it("never marks an unsent code as delivered", async () => {
  m.mail.mockRejectedValueOnce(Error("SMTP unavailable"));
  await expect(adminChallenge(ctx, "send")).rejects.toThrow("SMTP");
  expect(m.rpc.mock.calls.map((c) => c[1]._op)).toEqual(["status", "send"]);
});
it("binds the challenge to the current session without returning the OTP", async () => {
  const answer = await adminChallenge(ctx, "send");
  expect(answer).toEqual({ state: "email", sent_to: "a***@example.invalid" });
  const digits = m.mail.mock.calls[0][1];
  expect(digits).toMatch(/^\d{6}$/);
  expect(m.rpc.mock.calls[1][1]._hash).not.toBe(digits);
  expect(m.rpc.mock.calls[2][1]).toMatchObject({
    _sid: "session-a",
    _op: "delivered",
    _hash: m.rpc.mock.calls[1][1]._hash,
  });
});
it("refresh resumes a pending challenge without sending another email", async () => {
  m.rpc.mockResolvedValueOnce({ data: "totp" });
  expect((await adminChallenge(ctx, "status")).state).toBe("totp");
  expect(m.mail).not.toHaveBeenCalled();
});
it("does not issue challenges for non-admins, missing sessions or changed addresses", async () => {
  m.rpc.mockResolvedValueOnce({ data: "denied" });
  expect((await adminChallenge(ctx, "send")).state).toBe("denied");
  await expect(adminChallenge({ ...ctx, claims: { email } }, "send")).rejects.toThrow();
  await expect(
    adminChallenge({ ...ctx, claims: { ...ctx.claims, email: "other@example.invalid" } }, "send"),
  ).rejects.toThrow();
  expect(m.mail).not.toHaveBeenCalled();
});
