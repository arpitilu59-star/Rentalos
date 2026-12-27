import { it, expect, vi, afterEach } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { authSendGuard as web } from "../auth-send-guard";
import { authSendGuard as tenant } from "../../../mobile/src/lib/auth-send-guard";
import { authSendGuard as partner } from "../../../landlord/src/lib/auth-send-guard";
import { actionKey } from "../action-window.server";
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
for (const [name, guard] of Object.entries({ web, tenant, partner }))
  it(
    name + " blocks repeated email and phone sends but allows verification and a later resend",
    async () => {
      vi.useFakeTimers();
      const host = "https://qa.example.test";
      const send = vi.fn(async () => Response.json({}));
      const client = guard(host, send);
      const call = (op: string, body: object) =>
        client(host + "/auth/v1/" + op, {
          method: op === "user" ? "PUT" : "POST",
          body: JSON.stringify(body),
        });
      const user = { email: "QA@example.invalid" },
        phone = { phone: "+916000000000" };
      const taps = await Promise.all(Array.from({ length: 20 }, () => call("signup", user)));
      expect(taps.filter((r) => r.ok)).toHaveLength(1);
      expect(send).toHaveBeenCalledTimes(1);
      expect((await call("otp", { email: "qa@example.invalid" })).status).toEqual(429);
      expect((await call("verify", user)).ok).toBe(true);
      expect((await call("otp", phone)).ok).toBe(true);
      expect((await call("user", phone)).status).toBe(429);
      expect((await call("recover", user)).ok).toBe(true);
      expect((await call("recover", user)).status).toBe(429);
      vi.advanceTimersByTime(61000);
      expect((await call("resend", user)).ok).toBe(true);
      expect((await call("otp", phone)).ok).toBe(true);
    },
  );
it("shared reservation accepts one identical action, isolates accounts and releases expired entries", async () => {
  vi.stubEnv("REQUEST_HASH_SECRET", "fixture-only");
  const k = actionKey("one", "booking", { a: "A", b: 2 });
  expect(k).toBe(actionKey("one", "booking", { b: 2, a: "A" }));
  expect(k).not.toBe(actionKey("two", "booking", { b: 2, a: "A" }));
  const db = new PGlite();
  try {
    await db.exec("create role anon;create role authenticated;create role service_role;");
    await db.exec(readFileSync("supabase/migrations/20261226000004_action_windows.sql", "utf8"));
    const reserve = async () =>
      (
        await db.query<{ accepted: boolean }>("select reserve_action($1,$2) accepted", [
          k,
          randomUUID(),
        ])
      ).rows[0].accepted;
    const results = await Promise.all(Array.from({ length: 30 }, reserve));
    expect(results.filter(Boolean)).toHaveLength(1);
    await db.query("select finish_action($1,$2)", [k, randomUUID()]);
    expect(await reserve()).toBe(false);
    await db.exec("update action_windows set expires_at=now()-interval '10 seconds'");
    expect(await reserve()).toBe(true);
  } finally {
    await db.close();
  }
}, 60000);
