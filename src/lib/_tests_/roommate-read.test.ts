import { afterEach, expect, it, vi } from "vitest";
import { readRoommates } from "../roommate-read";

afterEach(() => vi.useRealTimers());

it("retries a network failure once and returns the matches", async () => {
  const read = vi
    .fn()
    .mockRejectedValueOnce(new TypeError("Failed to fetch"))
    .mockResolvedValue(["match"]);
  await expect(readRoommates(read, new AbortController().signal)).resolves.toEqual(["match"]);
  expect(read).toHaveBeenCalledTimes(2);
});

it("does not retry permissions or application errors", async () => {
  const read = vi.fn().mockRejectedValue(new Error("Unauthorized"));
  await expect(readRoommates(read, new AbortController().signal)).rejects.toThrow("Unauthorized");
  expect(read).toHaveBeenCalledTimes(1);
});

it("aborts both slow requests and settles even if the provider ignores cancellation", async () => {
  vi.useFakeTimers();
  const read = vi.fn((_signal: AbortSignal) => new Promise<never>(() => {}));
  const task = readRoommates(read, new AbortController().signal);
  const check = expect(task).rejects.toMatchObject({ name: "AbortError" });
  await vi.advanceTimersByTimeAsync(16000);
  await check;
  expect(read.mock.calls.map(([s]) => s.aborted)).toEqual([true, true]);
  expect(vi.getTimerCount()).toBe(0);
});

it("cancels a pending read on navigation, without a second request", async () => {
  const owner = new AbortController();
  const read = vi.fn((_signal: AbortSignal) => new Promise<never>(() => {}));
  const task = readRoommates(read, owner.signal);
  owner.abort();
  await expect(task).rejects.toMatchObject({ name: "AbortError" });
  expect(read).toHaveBeenCalledTimes(1);
  expect(read.mock.calls[0][0].aborted).toBe(true);
});
