// A client-local lock covers the time before React disables a button.
// Supabase's Auth cooldown remains authoritative across sessions and devices.
export function authSendGuard(projectUrl: string, send: typeof fetch): typeof fetch {
  const host = new URL(projectUrl).origin;
  const pending = new Set<string>();
  const until = new Map<string, number>();
  return async (input, init) => {
    const address =
      typeof input === "string" ? input : "url" in input ? input.url : input.toString();
    const url = new URL(address);
    const method = (
      init?.method || (typeof input === "object" && "method" in input ? input.method : "GET")
    ).toUpperCase();
    if (
      url.origin !== host ||
      !["PUT", "POST"].includes(method) ||
      !/^\/auth\/v1\/(signup|resend|otp|recover|user)$/.test(url.pathname)
    )
      return send(input, init);
    let data: { email?: unknown; phone?: unknown };
    try {
      data = JSON.parse(
        typeof init?.body === "string" ? init.body : await (input as Request).clone().text(),
      );
    } catch {
      return send(input, init);
    }
    const addressKey =
      typeof data?.email === "string"
        ? data.email.trim().toLowerCase()
        : typeof data?.phone === "string"
          ? data.phone.replace(/\D/g, "")
          : "";
    if (!addressKey) return send(input, init);
    const key = (url.pathname.endsWith("/recover") ? "reset:" : "verify:") + addressKey;
    const now = Date.now();
    for (const [k, deadline] of until) if (deadline <= now) until.delete(k);
    if (pending.has(key) || until.has(key)) {
      const seconds = Math.max(1, Math.ceil(((until.get(key) ?? now + 60000) - now) / 1000));
      return new Response(
        JSON.stringify({
          code: "over_email_send_rate_limit",
          message: "Request already submitted. Check your latest message or wait " + seconds + "s.",
        }),
        {
          status: 429,
          headers: { "Content-Type": "application/json", "Retry-After": String(seconds) },
        },
      );
    }
    pending.add(key);
    try {
      const response = await send(input, init);
      // A masked response for an existing account can be a successful no-op.
      // Keep the original body intact for the Supabase client.
      if (url.pathname.endsWith("/signup") && response.ok) {
        const signup = await response
          .clone()
          .json()
          .catch(() => null);
        if (signup?.identities?.length === 0 && !signup?.access_token) return response;
      }
      if (response.ok || response.status === 429) until.set(key, Date.now() + 60000);
      return response;
    } finally {
      pending.delete(key);
    }
  };
}
