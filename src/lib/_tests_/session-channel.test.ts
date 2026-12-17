import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { subscribeWithSession } from "../session-channel";

function fixture(token: string | null = "restored-session") {
  const setAuth = vi.fn(async (_token: string) => {});
  const getSession = async () => ({
    data: { session: token ? { access_token: token } : null },
    error: null,
  });
  const remove = vi.fn();
  const subscribe = vi.fn(() => remove);
  return { client: { auth: { getSession }, realtime: { setAuth } }, setAuth, subscribe, remove };
}

it("finishes realtime authentication before the first channel join on restored login", async () => {
  const { client, setAuth, subscribe, remove } = fixture();
  let resolve!: () => void;
  setAuth.mockImplementation(() => new Promise<void>(done => { resolve = done; }));
  const close = subscribeWithSession(client, subscribe);
  await Promise.resolve();
  expect(setAuth).toHaveBeenCalledWith("restored-session");
  expect(subscribe).not.toHaveBeenCalled();
  resolve();
  await Promise.resolve();
  expect(subscribe).toHaveBeenCalledTimes(1);
  close();
  close();
  expect(remove).toHaveBeenCalledTimes(1);
});

it("never opens an anonymous channel when the session is missing or fails", async () => {
  const { client, subscribe, setAuth } = fixture(null);
  subscribeWithSession(client, subscribe);
  await Promise.resolve();
  expect(setAuth).not.toHaveBeenCalled();
  const loggedIn = fixture();
  loggedIn.setAuth.mockRejectedValueOnce(new Error("offline"));
  subscribeWithSession(loggedIn.client, subscribe);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(subscribe).not.toHaveBeenCalled();
});

it("does not connect a stale chat after switching screens while authentication is pending", async () => {
  const { client, subscribe } = fixture();
  const stop = subscribeWithSession(client, subscribe);
  await Promise.resolve();
  stop();
  await Promise.resolve();
  expect(subscribe).not.toHaveBeenCalled();
});

it("keeps standalone web and Android chat modules identical (node scripts/sync-chat.mjs)", () => {
  const source = (path: string) => readFileSync(path, "utf8").replaceAll("\r\n", "\n");
  for (const name of ["session-channel", "roommate-events"]) {
    expect(source("mobile/src/lib/" + name + ".ts")).toBe(source("src/lib/" + name + ".ts"));
  }
});
