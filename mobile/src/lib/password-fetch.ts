import { authSendGuard } from "./auth-send-guard";
/** Only password grants go through RentalOS. Refresh tokens, OTP and OAuth stay with Supabase. */
export function passwordGrantFetch(projectUrl: string, apiBase: string): typeof fetch {
  const tokenUrl = new URL("/auth/v1/token", projectUrl);
  return authSendGuard(projectUrl, async (input, init) => {
    const address =
      typeof input === "string" ? input : "url" in input ? input.url : input.toString();
    const url = new URL(address);
    if (
      url.origin !== tokenUrl.origin ||
      url.pathname !== tokenUrl.pathname ||
      url.searchParams.get("grant_type") !== "password"
    )
      return fetch(input, init);
    const request = new Request(input, init);
    return fetch(`${apiBase}/api/auth/password`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: await request.text(),
      signal: request.signal,
    });
  });
}
