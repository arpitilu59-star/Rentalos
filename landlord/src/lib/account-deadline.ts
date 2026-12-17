// A refresh can wait for the SDK storage lock before the HTTP request even starts.
// Race the entire check. An aborted or late result never unlocks the portal.
export function withAccountDeadline<T>(
  signal: AbortSignal,
  check: (requestSignal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  return new Promise<T>((resolve, reject) => {
    const cancel = () => {
      cleanup();
      reject(new Error("Account check interrupted"));
      controller.abort();
    };
    const timer = setTimeout(cancel, 8000);
    function cleanup() {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
    }
    if (signal.aborted) return cancel();
    signal.addEventListener("abort", cancel);
    Promise.resolve().then(() => check(controller.signal)).then(resolve, reject).finally(cleanup);
  });
}
