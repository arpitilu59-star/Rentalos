/**
 * REST layer for the Rentalos mobile app (/api/app/*). Web uses TanStack server functions, which a
 * native app can't call, so this exposes the same logic over plain JSON with Bearer-token auth.
 */
import { createClient } from "@supabase/supabase-js";

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

async function verifiedUser(request: Request) {
  const h = request.headers.get("authorization") ?? "";
  if (!h.startsWith("Bearer ")) return null;
  const token = h.slice(7).trim();
  if (!token || !process.env.SUPABASE_URL || !process.env.SUPABASE_PUBLISHABLE_KEY) return null;
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, {
    global: { headers: { Authorization: h } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await sb.auth.getUser(token);
  return error || !data.user ? null : { user: data.user, client: sb };
}

export async function userFromRequest(request: Request): Promise<string | null> {
  return (await verifiedUser(request))?.user.id ?? null;
}

const str = (v: unknown, max: number): string =>
  typeof v === "string" ? v.trim().slice(0, max) : "";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (v: unknown): string => {
  const s = str(v, 40);
  if (!UUID.test(s)) throw new Error("Invalid id.");
  return s;
};

export async function handleMobileApi(request: Request, path: string): Promise<Response> {
  let complete:(()=>Promise<void>)|undefined;
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  try {
    if (path === "/api/app/push/wake") {
      if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
      const { readSmallJson } = await import("./request-safety.server");
      const body = await readSmallJson(request, 256).catch(() => null) as { nonce?: string } | null;
      if (typeof body?.nonce !== "string" || !UUID.test(body.nonce)) return json({ error: "Invalid wake request" }, 400);
      const { dispatchPendingPush } = await import("./push.server");
      const result = await dispatchPendingPush(100,body.nonce);
      if (!result) return json({ error: "Expired wake request" }, 403);
      return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
    }
    // Scheduler endpoint: shared secret, no user.
    if (path === "/api/app/push/dispatch") {
      const secret = process.env.PUSH_DISPATCH_SECRET || process.env.WHATSAPP_DISPATCH_SECRET;
      if (!secret) return json({ error: "Push dispatch not configured" }, 500);
      if (request.method !== "POST" || request.headers.get("authorization") !== `Bearer ${secret}`)
        return json({ error: "Unauthorized" }, 401);
      const { dispatchPendingPush } = await import("./push.server");
      return json(await dispatchPendingPush());
    }
    if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
    const identity = await verifiedUser(request);
    const account = identity?.user;
    const me = account?.id;
    if (!identity || !me) return json({ error: "Please sign in again." }, 401);
    if(path.startsWith("/api/app/tenant-access/")){
      const {tenantAccessApi}=await import("./whatsapp/tenant-access.server");
      return tenantAccessApi(request,me,path.slice("/api/app/tenant-access/".length));
    }
    if (path.startsWith("/api/app/pg/")) {
      const {pgApi}=await import("./pg-invites.server");
      return pgApi(request,me,path.slice("/api/app/pg/".length));
    }
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    if(path==="/api/app/account/close"){
      if(body.confirm!=="DELETE" || typeof body.permanent!=="boolean")return json({error:"Confirm deletion."},400);
      const {closeAccount}=await import("./account-care.server");
      return json(await closeAccount(me,body.permanent));
    }
    if(process.env.RENTALOS_ACTION_WINDOWS==="true"){
      complete=await (await import("./action-window.server")).reserveAction(me,path,body);
    }
    if (path.startsWith("/api/app/whatsapp-link/")) {
      const link = await import("./whatsapp/profile-link.server");
      switch (path.slice("/api/app/whatsapp-link/".length)) {
        case "status": return json(await link.profileLinkStatus(me));
        case "activation": return json(await (await import("./whatsapp/device.server")).activationChallenge(me,body));
        case "pair": return json(await (await import("./whatsapp/pairing.server")).startChatPairing(me,body));
        case "start":
        case "confirm": return json({error:"Use Connect WhatsApp in the latest signed app."},403);
        case "consent": return json(await link.setProfileLinkConsent(me, body.enabled));
        case "unlink": return json(await link.removeProfileLink(me));
        default: return json({ error: "Unknown WhatsApp action." }, 404);
      }
    }

    if (path === "/api/app/room/engagement") {
      const { recordEngagement } = await import("./room-insights.server");
      return recordEngagement(request, me, body);
    }
    if (path === "/api/app/l/insights" || path === "/api/app/l/insights/preferences") {
      const I = await import("./room-insights.server");
      return json(
        path.endsWith("/preferences")
          ? await I.saveInsightPreferences(me, body)
          : await I.getOwnerInsights(me),
      );
    }

    if (path === "/api/app/push/check") {
      const { isExpoToken, DEFAULT_PREFS, pushDecision } = await import("./push");
      const token = str(body.token, 200);
      if (!isExpoToken(token) || (body.appRole !== "tenant" && body.appRole !== "landlord"))
        return json({ error: "Invalid device registration" }, 400);
      const { getAdmin } = await import("./whatsapp/db");
      const admin = await getAdmin();
      const prefs = await admin.from("notification_prefs").select("*").eq("user_id", me).maybeSingle().throwOnError();
      const decision = pushDecision(prefs.data ?? DEFAULT_PREFS, "phone_notification_check", new Date());
      if (decision !== "send") return json({ status: decision === "skip" ? "muted" : "quiet" });
      const result = await admin.rpc("queue_phone_notification_check", { _user: me, _token: token, _role: body.appRole }).throwOnError();
      return json({ status: result.data });
    }
    if (path === "/api/app/push-token" || path === "/api/app/push-token/remove") {
      const token = str(body.token, 200);
      const platform = body.platform === "ios" ? "ios" : "android";
      const { isExpoToken } = await import("./push");
      if (!isExpoToken(token)) return json({ error: "Invalid push token." }, 400);
      const { getAdmin } = await import("./whatsapp/db");
      const admin = await getAdmin();
      if (path.endsWith("/remove")) {
        const { error } = await admin.from("push_tokens").delete().eq("user_id", me).eq("token", token);
        return error ? json({ error: "Could not unregister this phone." }, 503) : json({ ok: true });
      }
      const appRole = body.appRole === "tenant" || body.appRole === "landlord" ? body.appRole : null;
      const { error } = await admin
        .from("push_tokens")
        .upsert(
          { user_id: me, token, platform, app_role: appRole, last_seen_at: new Date().toISOString() },
          { onConflict: "token" },
        );
      if (error) return json({ error: "Could not register this phone. Please try again." }, 503);
      return json({ ok: true });
    }

    if (path === "/api/app/feedback" || path === "/api/app/track") {
      const P = await import("./product.server");
      const { getAdmin } = await import("./whatsapp/db");
      const admin = await getAdmin();
      const role = (await (await import("./mobile-landlord.server")).isLandlord(admin, me))
        ? "landlord"
        : "tenant";
      const platform = body.platform === "ios" ? "ios" : "android";
      if (path === "/api/app/track") {
        await P.trackEvent(me, str(body.event, 60), { role, platform, props: body.props });
        return json({ ok: true });
      }
      try {
        return json(await P.saveFeedback(me, P.parseFeedback({ ...body, platform }, role)));
      } catch (e) {
        return json({ error: e instanceof Error ? e.message : "Couldn't save feedback." }, 400);
      }
    }

    if (path === "/api/app/home") {
      const { getAdmin } = await import("./whatsapp/db");
      const admin = await getAdmin();
      const email = account.email?.toLowerCase() ?? null;
      const [profile, tenancy, booking, verification] = await Promise.all([
        admin.from("tenant_contacts").select("full_name").eq("id", me).maybeSingle(),
        admin.from("tenants").select("id, name, rent_share, active, rooms(room_number, rent_amount, properties(name, myr_city, city))")
          .eq("tenant_user_id", me).eq("active", true),
        admin.from("bookings").select("id, status, created_at, rooms(room_number, rent_amount, properties(name, myr_city, city))")
          .eq("tenant_user_id", me).in("status", ["pending","rejected"]).order("created_at", { ascending: false }).limit(10),
        admin.rpc("tenant_verified", { _uid: me }),
      ]);
      if (profile.error || tenancy.error || booking.error || verification.error) throw new Error("Could not load your dashboard. Please retry.");
      const prof = profile.data, tenants = tenancy.data, pending = booking.data, tv = verification.data;
      const ids = (tenants ?? []).map((t: { id: string }) => t.id);
      const { data: bills } = ids.length
        ? await admin
            .from("bills")
            .select("id, tenant_id, total_amount, amount_paid, due_date, status")
            .in("tenant_id", ids)
            .order("due_date", { ascending: true })
            .limit(60)
        : { data: [] };
      const unpaid = (
        (bills ?? []) as Array<{
          total_amount: number | null;
          amount_paid: number | null;
          due_date: string;
          status: string | null;
        }>
      ).filter((b) => (b.total_amount ?? 0) - (b.amount_paid ?? 0) > 0 && b.status !== "paid");
      const tenantName =
        ((tenants ?? []) as Array<{ name?: string | null }>)
          .map((t) => t.name)
          .find((n) => !!n && n.trim().length > 1) ?? null;
      return json({
        name:
          tenantName ?? (prof?.full_name as string | null) ?? (email ? email.split("@")[0] : null),
        verified: tv === true,
        tenancies: tenants ?? [],
        outstanding: unpaid.reduce((n, b) => n + ((b.total_amount ?? 0) - (b.amount_paid ?? 0)), 0),
        nextDue: unpaid[0] ?? null,
        pendingBookings: pending ?? [],
      });
    }

    if (path === "/api/app/roommate-profile") {
      const { getAdmin } = await import("./whatsapp/db");
      const admin = await getAdmin();
      if (body.save === true) {
        const num = (v: unknown) =>
          typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
        const pick = <T extends string>(v: unknown, ok: readonly T[]): T | null =>
          ok.includes(v as T) ? (v as T) : null;
        const age = num(body.age);
        const row = {
          user_id: me,
          display_name: str(body.display_name, 60) || null,
          age: age !== null && age >= 16 && age <= 90 ? Math.round(age) : null,
          gender: pick(body.gender, ["male", "female", "other"] as const),
          city: str(body.city, 80) || null,
          occupation: str(body.occupation, 120) || null,
          bio: str(body.bio, 300) || null,
          smoking: typeof body.smoking === "boolean" ? body.smoking : null,
          sleep_schedule: pick(body.sleep_schedule, ["early_bird", "night_owl"] as const),
          diet: pick(body.diet, ["veg", "non_veg", "vegan"] as const),
          budget_min: num(body.budget_min),
          budget_max: num(body.budget_max),
          looking_for_roommate: body.looking_for_roommate === true,
        };
        const { error } = await admin
          .from("myr_user_profiles")
          .upsert(row, { onConflict: "user_id" });
        if (error) return json({ error: "Couldn't save your profile." }, 400);
      }
      const { data: mine } = await admin
        .from("myr_user_profiles")
        .select("*")
        .eq("user_id", me)
        .maybeSingle();
      return json({ profile: mine ?? null });
    }

    if (path === "/api/app/roommate/invite") {
      const {inviteRoommate}=await import("./roommate-eligibility.server");
      return json(await inviteRoommate(me,uuid(body.other)));
    }
    if (path === "/api/app/roommate/matches") {
      const { getAdmin } = await import("./whatsapp/db");
      const { scoreMatch } = await import("./myr-roommate.functions");
      const admin = await getAdmin();
      const { data: mine } = await admin
        .from("myr_user_profiles")
        .select("*")
        .eq("user_id", me)
        .maybeSingle();
      if (!mine || !mine.looking_for_roommate) return json({ matches: [], profile: mine ?? null });
      let q = admin
        .from("myr_user_profiles")
        .select(
          "user_id, display_name, age, gender, city, occupation, bio, smoking, sleep_schedule, diet, budget_min, budget_max",
        )
        .eq("looking_for_roommate", true)
        .neq("user_id", me);
      if (mine.city) q = q.eq("city", mine.city);
      const { data: cands } = await q.limit(200);
      const {eligibleRoommates}=await import("./roommate-eligibility.server");
      const matches = (await eligibleRoommates(mine,cands ?? []))
        .map((c) => ({ ...c, ...scoreMatch(mine, c) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 20);
      return json({ matches, profile: mine });
    }

    {
      const t = await import("./mobile-tenant.server");
      switch (path.slice("/api/app/".length)) {
        case "room/terms":
          return json(await t.roomTerms(uuid(body.room_id)));
        case "booking/create":
          return json(await t.createBookingFromApp(me, body));
        case "booking/list":
          return json(await t.myBookings(me));
        case "booking/reaccept":
          return json(await t.reacceptBooking(me, body));
        case "booking/cancel":
          return json(await t.cancelBooking(me, uuid(body.booking_id)));
        case "offer/confirm": {
          const { getAdmin } = await import("./whatsapp/db");
          const { confirmOffer } = await import("./offers.server");
          return json(
            await confirmOffer(
              await getAdmin(),
              me,
              uuid(body.booking_id),
              str(body.move_in_date, 10),
            ),
          );
        }
        case "offer/respond":
          return json(await t.respondOfferFromApp(me, body));
        case "bills":
          return json(await t.myBills(me));
        case "pay/info":
          return json(await t.payInfo(me, uuid(body.bill_id)));
        case "pay/submit":
          return json(await t.submitProof(me, body));
        case "room/video":
          return json(await t.roomVideo(uuid(body.room_id)));
        case "docs":
          return json(await t.myDocuments(me));
        case "notif/read":
          return json(await t.markNotifRead(me, body.id ? uuid(body.id) : null));
        case "kyc":
          return json(await t.kycList(me));
        case "kyc/upload":
          return json(await t.kycUpload(me, body));
        case "meter":
          return json(await t.meterOverview(me));
        case "meter/submit":
          return json(await t.meterSubmit(me, body));
        case "profile/name":
          return json(await t.setMyName(me, str(body.name, 80)));
        case "stay":
          return json(await t.myStay(me));
        case "stay/notice":
          return json(await t.requestNotice(me, body));
        case "account/delete":
          return json(await t.deleteAccount(me, str(body.confirm, 10)));
        case "notif/prefs":
          return json(await t.getPrefs(me));
        case "notif/prefs/save":
          return json(await t.savePrefs(me, body));
        case "tickets":
          return json(await t.listTickets(me));
        case "tickets/create":
          return json(await t.createTicket(me, body));
      }
    }

    if (path.startsWith("/api/app/l/")) {
      const L = await import("./mobile-landlord.server");
      const route = path.slice("/api/app/l/".length);
      if (route === "claim") {
        const { error } = await identity.client.rpc("claim_primary_role", { _role: "landlord" });
        if (error) throw new Error(error.message);
        return json({ ok: true });
      }
      if (route === "me") return json(await L.landlordMe(me));
      // Everything below is landlord-only: tenant accounts are refused here.
      const { getAdmin } = await import("./whatsapp/db");
      if (!(await L.isLandlord(await getAdmin(), me)))
        return json(
          {
            error:
              "Ye RentalOS Partner landlord app hai. Tenant account se yahan kaam nahi hota — Rentalos app use karein.",
          },
          403,
        );
      switch (route) {
        case "home":
          return json(await L.landlordHome(me));
        case "profile/save":
          return json(await L.saveProfile(me, body));
        case "settings":
          return json(await L.getBillingDefaults(me));
        case "settings/save":
          return json(await L.saveBillingDefaults(me, body));
        case "deposits":
          return json(await L.listDeposits(me));
        case "deposit/create":
          return json(await L.createDeposit(me, body));
        case "deposit/settle":
          return json(await L.settleDeposit(me, body));
        case "moves":
          return json(await L.listMoves(me));
        case "move/create":
          return json(await L.createMove(me, body));
        case "properties":
          return json(await L.listProperties(me));
        case "property/save":
          return json(await L.saveProperty(me, body));
        case "property/delete":
          return json(await L.deleteProperty(me, body));
        case "room/save":
          return json(await L.saveRoom(me, body));
        case "room/delete":
          return json(await L.deleteRoom(me, body));
        case "terms":
          return json(await L.getTerms(me, body));
        case "terms/publish":
          return json(await L.publishTerms(me, body));
        case "videos":
          return json(await L.listVideos(me, body));
        case "video/add":
          return json(await L.addVideo(me, body));
        case "video/delete":
          return json(await L.deleteVideo(me, body));
        case "photos":
          return json(await L.listPhotos(me, body));
        case "photo/add":
          return json(await L.addPhoto(me, body));
        case "photo/delete":
          return json(await L.deletePhoto(me, body));
        case "listing":
          return json(await L.getListing(me, body));
        case "listing/save":
          return json(await L.saveListing(me, body));
        case "listing/publish":
          return json(await L.publishListing(me, body));
        case "requests":
          return json(await L.listRequests(me));
        case "request/decide":
          return json(await L.decideRequest(me, body));
        case "offer/decide":
          return json(await L.decideOfferFromApp(me, body));
        case "offer/settings":
          return json(await L.offerSettings(me, body));
        case "offer/settings/save":
          return json(await L.saveOfferSettings(me, body));
        case "tenants":
          return json(await L.listTenants(me));
        case "tenant/save":
          return json(await L.saveTenant(me, body));
        case "tenant/moveout":
          return json(await L.moveOut(me, body));
        case "tenant/moveout-check":
          return json(await L.moveOutCheck(me, body));
        case "subscription":
          return json(await L.subscriptionInfo(me));
        case "verifications":
          return json(await L.ownVerifications(me));
        case "verification/create":
          return json(await L.createOwnVerification(me, body));
        case "verification":
          return json(await L.verificationStatus(me));
        case "bills":
          return json(await L.listBills(me, body));
        case "bill/draft":
          return json(await L.billDraft(me, body));
        case "bill/create":
          return json(await L.createBill(me, body));
        case "bill/paid":
          return json(await L.markPaid(me, body));
        case "bill":
          return json(await L.billDetail(me, body));
        case "bill/pdf":
          return json({pdf_url:(await L.billPdf(me, body)).pdf_url});
        case "bill/pause":
          return json(await L.billPauseReminders(me, body));
        case "bill/delete":
          return json(await L.billDelete(me, body));
        case "tenant/statement":
          return json(await L.tenantStatement(me, body));
        case "terms/history":
          return json(await L.termsHistory(me, body));
        case "whatsapp":
          return json(await L.whatsappStatus(me));
        case "partner":
          return json(await L.partnerStatus(me));
        case "partner/import":
          return json(await L.partnerImport(me, body));
        case "meter/analysis":
          return json(await L.meterAnalysis(me, body));
        case "kyc":
          return json(await L.kycStatus(me));
        case "kyc/submit":
          return json(await L.kycSubmit(me, body));
        case "inquiries":
          return json(await L.inquiries(me));
        case "inquiry/messages":
          return json(await L.inquiryMessages(me, body));
        case "inquiry/send":
          return json(await L.inquirySend(me, body));
        case "expenses":
          return json(await L.listExpenses(me, body));
        case "expense/add":
          return json(await L.addExpense(me, body));
        case "expense/delete":
          return json(await L.deleteExpense(me, body));
        case "reports":
          return json(await L.reports(me));
        case "bill/auto-send": {
          const { sendOwnerBill } = await import("./whatsapp/bill-delivery.server");
          const kind=body.kind ?? "pdf";
          if(kind!=="pdf" && kind!=="reminder" && kind!=="receipt") throw Error("Unknown delivery action.");
          return json(await sendOwnerBill(me, uuid(body.bill_id), kind));
        }
        case "bill/whatsapp":
          throw Error("Update RentalOS Partner to send from the RentalOS business number.");
        case "payments":
          return json(await L.listPendingPayments(me));
        case "payment/decide":
          return json(await L.decidePayment(me, body));
        case "meters":
          return json(await L.listMeters(me));
        case "meter/decide":
          return json(await L.decideMeter(me, body));
        case "meter/add":
          return json(await L.addMeterReading(me, body));
        case "meter/overview":
          return json(await L.meterOverview(me));
        case "meter/context":
          return json(await L.meterContext(me, body));
        case "meter/ocr":
          return json(await L.meterOcr(me, body));
        case "tickets":
          return json(await L.landlordTickets(me));
        case "ticket/status":
          return json(await L.setTicketStatus(me, body));
      }
      return json({ error: "Not found" }, 404);
    }

    if (path.startsWith("/api/app/roommate/")) {
      const c = await import("./roommate-chat.core.server");
      switch (path.slice("/api/app/roommate/".length)) {
        case "start": {
          const msg = str(body.message, 500);
          if (!msg) return json({ error: "Write a message first." }, 400);
          return json(await c.startChat(me, uuid(body.otherUserId), msg));
        }
        case "threads":
          return json(await c.listThreads(me));
        case "thread":
          return json(await c.getThread(me, uuid(body.threadId)));
        case "send": {
          const msg = str(body.body, 2000);
          if (!msg) return json({ error: "Write a message first." }, 400);
          return json(await c.sendMessage(me, uuid(body.threadId), msg));
        }
        case "respond": {
          const d = body.decision;
          if (d !== "accept" && d !== "decline" && d !== "block")
            return json({ error: "Invalid decision." }, 400);
          return json(await c.respond(me, uuid(body.threadId), d));
        }
        case "call":
          return json(await c.startCall(me, uuid(body.threadId)));
      }
    }
    return json({ error: "Not found" }, 404);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Something went wrong";
    // Messages thrown by our own rules are user-safe (e.g. "This conversation is blocked.").
    return json({ error: msg.slice(0, 200) }, 400);
  }finally{
    if(complete)await complete().catch(()=>undefined);
  }
}
