import { consumeLastCapturedError } from "./error-capture";
import { renderErrorPage } from "./error-page";

// Old tabs may call a server function removed by a deployment. TanStack
// displays a failed non-JSON response verbatim and treats plain JSON as success.
function isAction(request: Request): boolean {
  return (
    request.headers.get("x-tsr-serverFn") === "true" ||
    new URL(request.url).pathname.startsWith("/_server/")
  );
}

export function failureResponse(request: Request, status = 500): Response {
  const headers = { "cache-control": "no-store" };
  if (isAction(request)) {
    return new Response(
      "This action could not be completed. Refresh the page and check the current status before trying again.",
      { status, headers: { ...headers, "content-type": "text/plain; charset=utf-8" } },
    );
  }
  if (new URL(request.url).pathname.startsWith("/api/")) {
    return Response.json(
      { error: "Could not complete the request. Please try again." },
      { status, headers },
    );
  }
  return new Response(renderErrorPage(), {
    status,
    headers: { ...headers, "content-type": "text/html; charset=utf-8" },
  });
}

function isCatastrophicSsrErrorBody(body: string, responseStatus: number): boolean {
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return false;
  }

  if (!payload || Array.isArray(payload) || typeof payload !== "object") {
    return false;
  }

  const fields = payload as Record<string, unknown>;
  const expectedKeys = new Set(["message", "status", "unhandled"]);
  if (!Object.keys(fields).every((key) => expectedKeys.has(key))) {
    return false;
  }

  return (
    fields.unhandled === true &&
    fields.message === "HTTPError" &&
    (fields.status === undefined || fields.status === responseStatus)
  );
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
export async function normalizeFailure(request: Request, response: Response): Promise<Response> {
  const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
  if (response.status >= 400 && isAction(request) && contentType.includes("text/html")) {
    return failureResponse(request, response.status);
  }
  if (response.status < 500) return response;
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isCatastrophicSsrErrorBody(body, response.status)) {
    return response;
  }

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return failureResponse(request, response.status);
}
