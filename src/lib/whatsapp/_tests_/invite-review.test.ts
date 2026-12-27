import { afterEach, expect, test, vi } from "vitest";
import { reviewInviteTemplate } from "../template-setup.server";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("invite template has separate read and review actions that never send a message", async () => {
  vi.stubEnv("META_WHATSAPP_WABA_ID", "1234");
  vi.stubEnv("META_WHATSAPP_ACCESS_TOKEN", "test");
  const name = "rentalos_tenant_invite_v1";
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ data: [] }))
    .mockResolvedValueOnce(Response.json({ data: [] }))
    .mockResolvedValueOnce(Response.json({ status: "PENDING" }))
    .mockResolvedValueOnce(
      Response.json({ data: [{ name, category: "UTILITY", language: "hi", status: "PENDING" }] }),
    );
  vi.stubGlobal("fetch", fetcher);
  expect(await reviewInviteTemplate(false)).toEqual({ [name]: "MISSING" });
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(await reviewInviteTemplate(true)).toEqual({ [name]: "PENDING" });
  expect(await reviewInviteTemplate(true)).toEqual({ [name]: "UTILITY/hi/PENDING" });
  expect(fetcher).toHaveBeenCalledTimes(4);
  expect(fetcher.mock.calls.every(([url]) => url.includes("/1234/message_templates"))).toBe(true);
  expect(fetcher.mock.calls.filter(([, init]) => init.method === "POST")).toHaveLength(1);
  const body = JSON.parse(fetcher.mock.calls[2][1].body);
  expect(body).toMatchObject({ name, category: "UTILITY", language: "hi" });
  expect(body.components[1].buttons[0].url).toBe("https://www.rentalos.in/join/#{{1}}");
  expect(body).not.toHaveProperty("to");
});
