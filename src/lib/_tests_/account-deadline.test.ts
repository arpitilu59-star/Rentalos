import { afterEach, describe, expect, it, vi } from "vitest";
import { withAccountDeadline as tenant } from "../../../mobile/src/lib/account-deadline";
import { withAccountDeadline as partner } from "../../../landlord/src/lib/account-deadline";

afterEach(() => vi.useRealTimers());

describe.each([["RentalOS", tenant], ["Partner", partner]] as const)("%s account checks", (_, check) => {
  it("fails closed even if the SDK never starts a request, and lets a fresh attempt succeed", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const cancelled = vi.fn();
    const pending = check(controller.signal, signal => new Promise<string>(() => {
      signal.addEventListener("abort", cancelled);
    }));
    const result = expect(pending).rejects.toThrow("interrupted");
    await vi.advanceTimersByTimeAsync(8000);
    await result;
    expect(cancelled).toHaveBeenCalledTimes(1);
    await expect(check(controller.signal, async () => "ok")).resolves.toBe("ok");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("doesn't let a cancelled check authorize another account", async () => {
    const controller = new AbortController();
    const task = check(controller.signal, async () => "stale");
    controller.abort();
    await expect(task).rejects.toThrow();
  });
});
