// Only for read-only operations. Bound the wait even when a session provider
// cannot cancel its own promise, and abort the actual fetch when supported.
export async function readRoommates<T>(
  read: (signal: AbortSignal) => Promise<T>,
  lifetime: AbortSignal,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    if (lifetime.aborted) throw lifetime.reason;
    const request = new AbortController();
    const cancel = () => request.abort();
    lifetime.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(cancel, 8000);
    try {
      const interrupted = new Promise<never>((_, reject) =>
        request.signal.addEventListener("abort", () => reject(request.signal.reason), {
          once: true,
        }),
      );
      return await Promise.race([read(request.signal), interrupted]);
    } catch (error) {
      const networkFailure =
        error instanceof TypeError && /fetch|network|load failed/i.test(error.message);
      if (lifetime.aborted || attempt > 0 || (!request.signal.aborted && !networkFailure))
        throw error;
    } finally {
      clearTimeout(timer);
      lifetime.removeEventListener("abort", cancel);
    }
  }
}
