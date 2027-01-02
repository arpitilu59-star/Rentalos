import "./lib/error-capture";

import { failureResponse, normalizeFailure } from "./lib/server-errors";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m as { default?: ServerEntry }).default ?? (m as unknown as ServerEntry),
    );
  }
  return serverEntryPromise;
}

// Official Meta WhatsApp Cloud API endpoints. Handled here (raw fetch) because
// the installed TanStack Start has no raw-HTTP route API. Never throws:
// webhook errors answer 200 so Meta doesn't retry-storm; dispatch errors 500.
async function handleWhatsAppRoute(request: Request, path: string): Promise<Response> {
  let authed = false;
  try {
    if (path === "/api/whatsapp/webhook") {
      const { handleWebhookVerify, handleWebhookEvent } = await import("./lib/whatsapp/webhook");
      if (request.method === "GET") return handleWebhookVerify(new URL(request.url));
      if (request.method === "POST") return await handleWebhookEvent(request);
      return new Response("Method not allowed", { status: 405 });
    }
    // /api/whatsapp/dispatch — called by a scheduler with a shared secret.
    const secret = process.env.WHATSAPP_DISPATCH_SECRET;
    if (!secret) return new Response("Dispatch not configured", { status: 500 });
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
    if (request.headers.get("authorization") !== `Bearer ${secret}`) {
      return new Response("Unauthorized", { status: 401 });
    }
    authed = true;
    const operation=request.headers.get("x-rentalos-templates");
    if (operation === "auth_eligible") {
      const { requestEligibleAuthentication } = await import("./lib/whatsapp/template-setup.server");
      return Response.json({rentalos_auth_review: await requestEligibleAuthentication()}, {headers:{"cache-control":"no-store"}});
    }
    if (operation === "qa_pg" || operation === "qa_portal") {
      const {testInvitation} = await import("./lib/whatsapp/invite-qa.server");
      return Response.json({rentalos_qa: await testInvitation(operation === "qa_portal")}, {headers:{"cache-control":"no-store"}});
    }
    if(operation) {
      if(!["status","prepare","invite_status","invite_prepare","access_status","access_prepare"].includes(operation))return new Response("Invalid operation",{status:400});
      const {checkTemplates,reviewInviteTemplate}=await import("./lib/whatsapp/template-setup.server");
      if (operation.startsWith("invite_") || operation.startsWith("access_")) {
        return Response.json(await reviewInviteTemplate(operation.endsWith("_prepare"), operation.startsWith("access_")), {
          headers: { "cache-control": "no-store" },
        });
      }
      return Response.json(await checkTemplates(operation==="prepare"),{headers:{"cache-control":"no-store"}});
    }
    const { dispatchPendingNotifications } = await import("./lib/whatsapp/dispatch");
    const summary = await dispatchPendingNotifications();
    return new Response(JSON.stringify(summary), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  } catch (error) {
    console.error("[whatsapp] route error:", error);
    if (path === "/api/whatsapp/webhook") return new Response("ok", { status: 200 });
    // Only a caller that already proved the shared secret gets the reason (shown in the Actions log).
    const reason =
      authed && error instanceof Error ? error.message.slice(0, 300) : "Internal error";
    return new Response(JSON.stringify({ error: reason }), {
      status: 500,
      headers: { "content-type": "application/json" },
    });
  }
}

/** Dynamic sitemap: static pages + every city with live listings + every live room. */
async function handleSitemap(): Promise<Response> {
  try {
    const { buildSitemapXml } = await import("./lib/sitemap");
    const { SITE_URL } = await import("./lib/seo");
    const { loadSitemapData } = await import("./lib/city-listing.server");
    const { KNOWN_CITIES, slugifyCity } = await import("./lib/cities");
    const d = await loadSitemapData();
    const xml = buildSitemapXml(SITE_URL, [
      { path: "/", changefreq: "daily", priority: 1.0 },
      { path: "/myr/browse", changefreq: "daily", priority: 0.9 },
      { path: "/pricing", changefreq: "monthly", priority: 0.6 },
      { path: "/about", changefreq: "monthly", priority: 0.5 },
      { path: "/contact", changefreq: "monthly", priority: 0.5 },
      // Every known city is listed (even with no rooms yet) plus any other city that has live rooms.
      ...[...d.cities.map((c) => c.slug), ...KNOWN_CITIES.map((c) => slugifyCity(c))].map(
        (slug) => ({ path: `/rooms-in/${slug}`, changefreq: "daily" as const, priority: 0.8 }),
      ),
      ...d.rooms.map((r) => ({
        path: `/myr/room/${r.id}`,
        changefreq: "weekly" as const,
        priority: 0.6,
        lastmod: r.updatedAt,
      })),
    ]);
    return new Response(xml, {
      status: 200,
      headers: {
        "content-type": "application/xml; charset=utf-8",
        "cache-control": "public, s-maxage=3600, stale-while-revalidate=86400",
      },
    });
  } catch (error) {
    console.error("[sitemap] failed:", error);
    return new Response("Sitemap temporarily unavailable", {
      status: 503,
      headers: { "retry-after": "300" },
    });
  }
}

/** Public liveness check: no secrets, no config detail. 200 = app + database reachable. */
async function handleHealth(): Promise<Response> {
  let db = false;
  try {
    const { supabaseAdmin } = await import("./integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("admin_users")
      .select("id", { head: true, count: "exact" })
      .limit(1);
    db = !error;
  } catch {
    db = false;
  }
  return new Response(JSON.stringify({ ok: db, db, at: new Date().toISOString() }), {
    status: db ? 200 : 503,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

// These pages have a shared public HTML shell. All account data loads on the client.
const publicShells = new Set(["/", "/how-it-works", "/pricing", "/about", "/contact"]);
export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const path = new URL(request.url).pathname;
      if(path==="/join"||path.startsWith("/join/")){
        if(process.env.RENTALOS_PG_INVITES_ENABLED!=="true") return new Response("PG invitations unavailable",{status:404,headers:{"cache-control":"no-store"}});
        if(request.method!=="GET"&&request.method!=="HEAD")return new Response(null,{status:405});
        const {joinLanding}=await import("./lib/pg-landing.server");
        return joinLanding(path);
      }
      if(path==="/api/ready"&&request.method==="GET")return new Response(null,{status:204,headers:{"cache-control":"no-store","x-rentalos-time":String(Date.now())}});
      const near=path.match(/^\/api\/rooms\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\/nearby$/i);
      if(near && request.method==="GET"){
        const {nearby}=await import("./lib/nearby.server");
        return nearby(near[1]);
      }
      if (path === "/api/review") {
        const {reviewPost}=await import("./lib/community.server");
        return reviewPost(request);
      }
      if (path === "/api/survey") {
        const {surveyPost}=await import("./lib/community.server");
        return surveyPost(request);
      }
      if(path==="/api/auth/restore"){
        const {restoreAccount}=await import("./lib/account-care.server");
        return restoreAccount(request);
      }
      if (path === "/api/auth/password") {
        const { handlePasswordSignin } = await import("./lib/password-signin.server");
        return handlePasswordSignin(request);
      }
      if (path === "/api/auth/whatsapp/reverse") {
        const { handleReverseLogin } = await import("./lib/whatsapp/reverse-login.server");
        return handleReverseLogin(request);
      }
      if (path === "/api/auth/whatsapp/status" && request.method === "GET") {
        const { phoneLoginReady,phoneChannel } = await import("./lib/whatsapp/phone-auth.server");
        const { reverseReady } = await import("./lib/whatsapp/reverse-login.server");
        return Response.json({ available: phoneLoginReady(),channel:phoneChannel(),reverse:reverseReady() }, {headers: {"cache-control": "no-store"}});
      }
      if (path === "/api/auth/whatsapp/send") {
        const { handlePhoneHook } = await import("./lib/whatsapp/phone-auth.server");
        return await handlePhoneHook(request);
      }
      if (path === "/api/support/query") {
        const { handleSupportQuery } = await import("./lib/support.server");
        return await handleSupportQuery(request);
      }
      if (path === "/api/rooms/engagement") {
        const { handlePublicEngagement } = await import("./lib/room-insights.server");
        return await handlePublicEngagement(request);
      }
      if (path === "/sitemap.xml" && request.method === "GET") return await handleSitemap();
      if (path === "/api/health" && request.method === "GET") return await handleHealth();
      if (path.startsWith("/api/app/")) {
        const { handleMobileApi } = await import("./lib/mobile-api.server");
        return await handleMobileApi(request, path);
      }
      if (path === "/api/razorpay/webhook") {
        const { handleRazorpayWebhook } = await import("./lib/razorpay-webhook.server");
        return await handleRazorpayWebhook(request);
      }
      if (path === "/api/whatsapp/webhook" || path === "/api/whatsapp/dispatch") {
        return await handleWhatsAppRoute(request, path);
      }
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      if (request.method === "GET" && publicShells.has(path) && !new URL(request.url).search &&
          response.status === 200 && response.headers.get("content-type")?.includes("text/html") &&
          !response.headers.has("set-cookie") && !request.headers.has("authorization") &&
          !request.headers.has("cookie")) {
        const headers = new Headers(response.headers);
        headers.set("Vercel-CDN-Cache-Control", "public, s-maxage=120, stale-while-revalidate=300");
        headers.set("Cache-Control", "public, max-age=0, must-revalidate");
        return new Response(response.body, { status: response.status, headers });
      }
      return await normalizeFailure(request, response);
    } catch (error) {
      console.error(error);
      return failureResponse(request);
    }
  },
};
