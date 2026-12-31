import { reviewTime } from "./review-time";
/* eslint-disable @typescript-eslint/no-explicit-any -- joined rows from the service client */
/**
 * Tenant features of the mobile app (/api/app/*): booking with terms, bills + UPI payment proof,
 * maintenance tickets with photos. Same ownership/terms rules as the web server functions.
 */
import {
  missingAcks,
  REQUIRED_ACKS,
  ACK_LABELS,
  TermsSchema,
  completeness,
  termsToSpeech,
} from "./terms/schema";

const str = (v: unknown, max: number): string =>
  typeof v === "string" ? v.trim().slice(0, max) : "";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (v: unknown): string => {
  const s = str(v, 40);
  if (!UUID.test(s)) throw new Error("Invalid id.");
  return s;
};
const cleanDb = (m: string) => m.replace(/^.*?ERROR:\s*/, "").slice(0, 200);

async function admin() {
  const { getAdmin } = await import("./whatsapp/db");
  return (await getAdmin()) as any;
}

/** A contact match requires landlord approval before the tenant can access the room. */
export async function myTenantIds(a: any, me: string): Promise<string[]> {
  const { data } = await a.from("tenants").select("id").eq("tenant_user_id", me).eq("active", true);
  return (data ?? []).map((t: { id: string }) => t.id);
}

async function assertTenant(a: any, me: string, tenantId: string) {
  const { data } = await a
    .from("tenants")
    .select("id, owner_id, room_id, name")
    .eq("id", tenantId)
    .eq("tenant_user_id", me)
    .eq("active", true)
    .maybeSingle();
  if (!data) throw new Error("Forbidden");
  return data as { id: string; owner_id: string; room_id: string; name: string };
}

/** Terms a tenant must read + tick before requesting a room. */
export async function roomTerms(roomId: string) {
  const a = await admin();
  const { data: r } = await a
    .from("rooms")
    .select(
      "id, rent_amount, myr_deposit, is_public, myr_available, properties(name, is_public_listing, terms_summary, current_terms_version)",
    )
    .eq("id", roomId)
    .maybeSingle();
  if (!r || !r.is_public || !r.myr_available) throw new Error("Room not available");
  let terms = null;
  if (r.properties?.terms_summary) {
    const p = TermsSchema.safeParse(r.properties.terms_summary);
    if (p.success) terms = p.data;
  }
  return {
    terms,
    version: (r.properties?.current_terms_version as number | null) ?? null,
    completeness: terms ? completeness(terms) : 0,
    rent: Number(r.rent_amount ?? 0),
    deposit: r.myr_deposit != null ? Number(r.myr_deposit) : null,
    speech: terms
      ? termsToSpeech(terms, {
          rent: Number(r.rent_amount ?? 0),
          deposit: r.myr_deposit != null ? Number(r.myr_deposit) : null,
        })
      : null,
    acks: REQUIRED_ACKS.map((k) => ({ key: k, label: ACK_LABELS[k] })),
    // Public offer rules only (never the landlord's floor).
    offer: await (await import("./offers.server")).getRoomOfferInfo(a, roomId),
  };
}

export async function createBookingFromApp(me: string, body: Record<string, unknown>) {
  const a = await admin();
  const roomId = uuid(body.room_id);
  const name = str(body.tenant_name, 120);
  const mobile = str(body.tenant_mobile, 20).replace(/[^\d+]/g, "");
  const email = str(body.tenant_email, 200) || null;
  if (name.length < 2) throw new Error("Please enter your name.");
  if (mobile.replace(/\D/g, "").length < 10) throw new Error("Please enter a valid mobile number.");
  const acks = (
    typeof body.acknowledgements === "object" && body.acknowledgements ? body.acknowledgements : {}
  ) as Record<string, boolean>;

  const { data: r } = await a
    .from("rooms")
    .select("id, property_id, owner_id, is_public, myr_available, capacity")
    .eq("id", roomId)
    .maybeSingle();
  if (!r || !r.is_public || !r.myr_available) throw new Error("Room not available");
  const [{ count: active }, { data: mine }] = await Promise.all([
    a
      .from("tenants")
      .select("id", { count: "exact", head: true })
      .eq("room_id", r.id)
      .eq("active", true),
    a.from("bookings").select("id, room_id").eq("tenant_user_id", me).eq("status", "pending"),
  ]);
  if ((active ?? 0) >= (r.capacity ?? 1)) throw new Error("Room not available");
  if ((mine ?? []).some((b: { room_id: string }) => b.room_id === r.id))
    throw new Error("You already have a pending request for this room.");
  if ((mine ?? []).length >= 10)
    throw new Error("You have too many pending requests. Wait for owners to respond first.");

  const { data: prop } = await a
    .from("properties")
    .select("current_terms_version")
    .eq("id", r.property_id)
    .maybeSingle();
  if ("expected_terms_version" in body && (!prop || prop.current_terms_version!==body.expected_terms_version))
    throw Error("The terms changed. Please review the new version first.");
  if (prop?.current_terms_version != null && missingAcks(acks).length)
    throw new Error(
      "TERMS_REQUIRED: please read and tick every acknowledgement before sending the request.",
    );

  const O = await import("./offers.server");
  const offered = O.parseAmount(body.offered_rent);
  if (body.offered_rent != null && body.offered_rent !== "" && offered === null)
    throw O.offerError("OFFER_INVALID");
  if (offered !== null)
    return O.createOfferBooking(a, me, {
      room_id: roomId,
      tenant_name: name,
      tenant_mobile: mobile,
      tenant_email: email,
      message: str(body.message, 1000),
      acknowledgements: acks,
      listened: body.listened === true,
      offered_rent: offered,
    });
  const { data: ins, error } = await a
    .from("bookings")
    .insert({
      room_id: r.id,
      property_id: r.property_id,
      landlord_id: r.owner_id,
      tenant_user_id: me,
      tenant_name: name,
      tenant_mobile: mobile,
      tenant_email: email,
      message: str(body.message, 1000) || null,
      status: "pending",
    })
    .select("id")
    .single();
  if (error) throw new Error(cleanDb(error.message));

  const { error: accErr } = await a.rpc("record_terms_acceptance", {
    _user: me,
    _booking: ins.id,
    _acks: acks,
    _listened: body.listened === true,
  });
  if (accErr) {
    await a.from("bookings").delete().eq("id", ins.id); // never a request without its terms record
    throw new Error(cleanDb(accErr.message) || "Couldn't record the terms. Please try again.");
  }
  try {
    const { data: admins } = await a.from("admin_users").select("user_id").eq("active", true);
    if (admins?.length)
      await a.from("myr_notifications").insert(
        admins.map((x: { user_id: string }) => ({
          user_id: x.user_id,
          kind: "admin_new_booking",
          title: "New booking request",
          body: `${name} (${mobile}) requested a room. Verify it in Admin → Bookings.`,
          link: "/admin/bookings",
        })),
      );
  } catch {
    /* best-effort */
  }
  return { booking_id: ins.id as string, offer: null };
}

export async function myBookings(me: string) {
  const a = await admin();
  const O = await import("./offers.server");
  await O.expireOffers(a);
  const { data } = await a
    .from("bookings")
    .select(
      "id, status, created_at, property_id, offer_status, offered_rent, counter_rent, agreed_rent, offer_expires_at, offer_confirmed_at, rooms(room_number, rent_amount, myr_deposit, properties(name, myr_city, city, terms_summary, current_terms_version))",
    )
    .eq("tenant_user_id", me)
    .order("created_at", { ascending: false })
    .limit(50);
  const bookings = [];
  for (const b of (data ?? []) as any[]) {
    let needsReaccept = false;
    let terms: unknown = null;
    let version: number | null = null;
    if (["pending", "accepted"].includes(b.status)) {
      const { data: st } = await a.rpc("terms_reaccept_status", { _booking: b.id });
      needsReaccept = !!(st as { needs?: boolean } | null)?.needs;
      if (needsReaccept && b.rooms?.properties?.terms_summary) {
        const p = TermsSchema.safeParse(b.rooms.properties.terms_summary);
        if (p.success) {
          terms = p.data;
          version = (b.rooms.properties.current_terms_version as number | null) ?? null;
        }
      }
    }
    const { terms_summary: _t, current_terms_version: _v, ...prop } = b.rooms?.properties ?? {};
    bookings.push({
      id: b.id,
      status: b.status,
      created_at: b.created_at,
      rooms: b.rooms ? { ...b.rooms, properties: prop } : null,
      needsReaccept,
      terms,
      version,
      offer: O.tenantOfferView(b),
    });
  }
  return { bookings, acks: REQUIRED_ACKS.map((k) => ({ key: k, label: ACK_LABELS[k] })) };
}

/** Tenant accepts a NEWER version of the terms for an existing booking (same rules as the web). */
export async function reacceptBooking(me: string, body: Record<string, unknown>) {
  const a = await admin();
  const acks = (
    typeof body.acknowledgements === "object" && body.acknowledgements ? body.acknowledgements : {}
  ) as Record<string, boolean>;
  if (missingAcks(acks).length)
    throw new Error("Please tick every acknowledgement before continuing.");
  const { error } = await a.rpc("record_terms_reacceptance", {
    _user: me,
    _booking: uuid(body.booking_id),
    _acks: acks,
    _listened: body.listened === true,
  });
  if (error)
    throw new Error(cleanDb(error.message) || "Couldn't record the terms. Please try again.");
  return { ok: true };
}

/** Tenant answers the landlord's counter offer: accept or decline. */
export async function respondOfferFromApp(me: string, body: Record<string, unknown>) {
  const a = await admin();
  const { respondOffer } = await import("./offers.server");
  return respondOffer(a, me, uuid(body.booking_id), body.action);
}

export async function cancelBooking(me: string, id: string) {
  const a = await admin();
  const { data: b } = await a
    .from("bookings")
    .select("id, status, tenant_user_id")
    .eq("id", id)
    .maybeSingle();
  if (!b || b.tenant_user_id !== me) throw new Error("Forbidden");
  if (b.status !== "pending") throw new Error("Only a pending request can be cancelled.");
  const { error } = await a.from("bookings").update({ status: "cancelled" }).eq("id", id);
  if (error) throw new Error("Couldn't cancel. Please try again.");
  return { ok: true };
}

export async function myBills(me: string) {
  const a = await admin();
  const ids = await myTenantIds(a, me);
  if (!ids.length) return { bills: [], tenancies: [], outstanding: 0 };
  const [{ data: bills }, { data: tenancies }] = await Promise.all([
    a
      .from("bills")
      .select(
        "id, tenant_id, total_amount, amount_paid, status, due_date, rent_period_start, rent_period_end, bill_kind, advance_credit, rent_amount, electricity_amount, water_amount, cleaning_amount, other_charges, other_charges_note, previous_dues, units_consumed, paid_at, rooms(room_number)",
      )
      .in("tenant_id", ids)
      .order("rent_period_start", { ascending: false })
      .limit(60),
    a.from("tenants").select("id, name, rooms(room_number, properties(name))").in("id", ids),
  ]);
  const outstanding = (bills ?? []).reduce(
    (s: number, b: any) => s + Math.max(0, (b.total_amount ?? 0) - (b.amount_paid ?? 0)),
    0,
  );
  return { bills: bills ?? [], tenancies: tenancies ?? [], outstanding };
}

export async function payInfo(me: string, billId: string) {
  const a = await admin();
  const { data: bill } = await a
    .from("bills")
    .select(
      "id, total_amount, amount_paid, status, due_date, rent_period_start, owner_id, tenant_id, rooms(room_number)",
    )
    .eq("id", billId)
    .maybeSingle();
  if (!bill) throw new Error("Bill not found");
  await assertTenant(a, me, bill.tenant_id);
  const [{ data: landlord }, { data: payments }, { data: gate }] = await Promise.all([
    a
      .from("profiles")
      .select("full_name, business_name, upi_id")
      .eq("id", bill.owner_id)
      .maybeSingle(),
    a
      .from("payments")
      .select("id, amount, upi_ref, verification_status, created_at, note")
      .eq("bill_id", bill.id)
      .order("created_at", { ascending: false }),
    a.rpc("terms_gate_status", { _tenant_id: bill.tenant_id }),
  ]);
  return {
    bill: { ...bill, due: Math.max(0, (bill.total_amount ?? 0) - (bill.amount_paid ?? 0)) },
    payee: {
      name: landlord?.business_name || landlord?.full_name || "Landlord",
      upi: landlord?.upi_id ?? null,
    },
    payments: payments ?? [],
    termsRequired: gate === "REQUIRED",
  };
}

export async function submitProof(me: string, body: Record<string, unknown>) {
  const a = await admin();
  const billId = uuid(body.bill_id);
  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000)
    throw new Error("Enter a valid amount.");
  const { data: bill } = await a
    .from("bills")
    .select("id, owner_id, tenant_id")
    .eq("id", billId)
    .maybeSingle();
  if (!bill) throw new Error("Bill not found");
  await assertTenant(a, me, bill.tenant_id);
  const { data: gate } = await a.rpc("terms_gate_status", { _tenant_id: bill.tenant_id });
  if (gate === "REQUIRED")
    throw new Error(
      "TERMS_REQUIRED: please accept the rental terms for your booking before paying.",
    );

  let screenshot_path: string | null = null;
  const b64 = typeof body.screenshot_base64 === "string" ? body.screenshot_base64 : "";
  if (b64) {
    if (b64.length > 8_000_000) throw new Error("Screenshot is too large.");
    const mime = /^image\/(jpeg|png|webp)$/.test(str(body.screenshot_mime, 30))
      ? str(body.screenshot_mime, 30)
      : "image/jpeg";
    const path = `${me}/${bill.id}/${Date.now()}.${mime.split("/")[1]}`;
    const { error: upErr } = await a.storage
      .from("payment-proofs")
      .upload(path, Buffer.from(b64, "base64"), { contentType: mime, upsert: false });
    if (upErr) throw new Error("Couldn't upload the screenshot. Please try again.");
    screenshot_path = path;
  }
  const upiRef = str(body.upi_ref, 64) || null;
  if (!upiRef && !screenshot_path)
    throw new Error("Add the UPI reference number or a payment screenshot.");
  const { data: ins, error } = await a
    .from("payments")
    .insert({
      owner_id: bill.owner_id,
      bill_id: bill.id,
      tenant_user_id: me,
      amount,
      method: "upi",
      upi_ref: upiRef,
      note: str(body.note, 500) || null,
      screenshot_path,
      verification_status: "submitted",
    })
    .select("id")
    .single();
  if (error) throw new Error(cleanDb(error.message));
  return { payment_id: ins.id as string };
}

export async function listTickets(me: string) {
  const a = await admin();
  const ids = await myTenantIds(a, me);
  if (!ids.length) return { tickets: [], tenancies: [] };
  const [{ data: tickets }, { data: tenancies }] = await Promise.all([
    a
      .from("maintenance_tickets")
      .select(
        "id, tenant_id, title, description, priority, status, photo_paths, resolution_notes, created_at",
      )
      .in("tenant_id", ids)
      .order("created_at", { ascending: false })
      .limit(50),
    a.from("tenants").select("id, rooms(room_number, properties(name))").in("id", ids),
  ]);
  const out = [];
  for (const t of (tickets ?? []) as any[]) {
    const photos: string[] = [];
    for (const p of ((t.photo_paths ?? []) as string[]).slice(0, 4)) {
      const { data: s } = await a.storage.from("ticket-photos").createSignedUrl(p, 3600);
      if (s?.signedUrl) photos.push(s.signedUrl);
    }
    out.push({ ...t, photos });
  }
  return { tickets: out, tenancies: tenancies ?? [] };
}

export async function createTicket(me: string, body: Record<string, unknown>) {
  const a = await admin();
  const t = await assertTenant(a, me, uuid(body.tenant_id));
  const title = str(body.title, 120);
  if (title.length < 2) throw new Error("Write what the problem is.");
  const priority = ["low", "medium", "high", "urgent"].includes(str(body.priority, 10))
    ? str(body.priority, 10)
    : "medium";
  const paths: string[] = [];
  const photos = Array.isArray(body.photos_base64)
    ? (body.photos_base64 as unknown[]).slice(0, 3)
    : [];
  for (const p of photos) {
    if (typeof p !== "string" || !p || p.length > 8_000_000) continue;
    const path = `${t.id}/${Date.now()}-${paths.length}.jpg`;
    const { error } = await a.storage
      .from("ticket-photos")
      .upload(path, Buffer.from(p, "base64"), { contentType: "image/jpeg", upsert: false });
    if (!error) paths.push(path);
  }
  const { error } = await a.from("maintenance_tickets").insert({
    owner_id: t.owner_id,
    tenant_id: t.id,
    room_id: t.room_id,
    title,
    description: str(body.description, 2000) || null,
    priority,
    status: "open",
    photo_paths: paths,
  });
  if (error) throw new Error(cleanDb(error.message));
  return { ok: true };
}

/** Latest verified, unexpired live video of a public room (signed URL, same rule as the web player). */
export async function roomVideo(roomId: string) {
  const a = await admin();
  const { data: room } = await a
    .from("rooms")
    .select("id, is_public, myr_available, properties!inner(is_public_listing)")
    .eq("properties.is_public_listing",true)
    .eq("id", roomId)
    .maybeSingle();
  if (!room || !room.is_public || !room.myr_available) return { url: null as string | null };
  const { data: row } = await a
    .from("live_feed_videos")
    .select("playback_path, preview_path, poster_path, processing_status, expires_at")
    .eq("room_id", roomId)
    .eq("verification_status", "verified")
    .eq("processing_status", "ready")
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!row) {
    const { verifiedPhotoCover } = await import("./room-cover.server");
    return verifiedPhotoCover(roomId);
  }
  const { signVideoAssets } = await import("./video-processing.server");
  return signVideoAssets(a, row);
}

/** Documents: terms the tenant accepted (immutable snapshots) and verified payment receipts. */
export async function myDocuments(me: string) {
  const a = await admin();
  const [{ data: acc }, { data: pays }] = await Promise.all([
    a
      .from("booking_terms_acceptances")
      .select(
        "id, booking_id, terms_version, accepted_at, snapshot_hash, snapshot, property_id, room_id, rooms(room_number, rent_amount, myr_deposit), properties(name)",
      )
      .eq("tenant_user_id", me)
      .order("accepted_at", { ascending: false })
      .limit(30),
    a
      .from("payments")
      .select(
        "id, amount, upi_ref, verified_at, created_at, bills(rent_period_start, rent_period_end, rooms(room_number, properties(name)))",
      )
      .eq("tenant_user_id", me)
      .eq("verification_status", "verified")
      .order("verified_at", { ascending: false })
      .limit(60),
  ]);
  return { terms: acc ?? [], receipts: pays ?? [] };
}

export async function markNotifRead(me: string, id: string | null) {
  const a = await admin();
  let q = a
    .from("myr_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", me)
    .is("read_at", null);
  if (id) q = q.eq("id", id);
  await q;
  return { ok: true };
}

// ---------- identity documents (admin verifies → "verified tenant") ----------
const DOC_TYPES = [
  "aadhaar",
  "pan",
  "driving_license",
  "voter_id",
  "passport",
  "college_id",
  "photo",
] as const;

export async function kycList(me: string) {
  const a = await admin();
  const [{ data: docs, error: listError }, { data: v, error: statusError }] = await Promise.all([
    a
      .from("tenant_documents")
      .select("id, doc_type, status, admin_note, created_at, reviewed_at")
      .eq("user_id", me)
      .order("created_at", { ascending: false }),
    a.rpc("tenant_verified", { _uid: me }),
  ]);
  if (listError || statusError) throw new Error("Could not load verified documents.");
  return { verified: v === true, docs: docs ?? [] };
}

export async function kycUpload(me: string, body: Record<string, unknown>) {
  const a = await admin();
  const type = str(body.doc_type, 30);
  if (!(DOC_TYPES as readonly string[]).includes(type)) throw new Error("Choose a document type.");
  const b64 = typeof body.image_base64 === "string" ? body.image_base64 : "";
  if (!b64 || b64.length > 4 * 1024 * 1024 || b64.length % 4 || /[^A-Za-z0-9+/=]/.test(b64))
    throw new Error("Choose a JPG, PNG, WebP or PDF up to 3 MB.");
  const file = Buffer.from(b64, "base64");
  const header = file.subarray(0,12);
  const format = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff ? ["jpg","image/jpeg"] :
    header.subarray(0,8).toString("hex") === "89504e470d0a1a0a" ? ["png","image/png"] :
    header.toString("ascii",0,4) === "RIFF" && header.toString("ascii",8) === "WEBP" ? ["webp","image/webp"] :
    header.toString("ascii",0,5) === "%PDF-" && type !== "photo" ? ["pdf","application/pdf"] : null;
  if (!format) throw new Error("This file format is unsupported.");
  const path = `${me}/${type}-${crypto.randomUUID()}.${format[0]}`;
  const storage = a.storage.from("tenant-docs");
  const { error: uploadError } = await storage.upload(path,file,{contentType:format[1],upsert:false});
  if (uploadError) throw new Error("Could not upload the document.");
  const { error } = await a.rpc("register_tenant_document",{_user:me,_type:type,_path:path});
  if (error) {
    // Remove only after a definite database rejection. A network timeout may follow a commit.
    if (error.code === "P0001" || error.code === "23505") {
      await storage.remove([path]);
      if (error.code === "23505" || error.message.includes("waiting for review")) throw new Error(reviewTime);
      throw new Error(error.message);
    }
    throw new Error("Could not confirm submission. Refresh your documents before retrying.");
  }
  return { ok: true };
}

// ---------- meter readings (tenant submits, landlord approves) ----------
export async function meterOverview(me: string) {
  const a = await admin();
  const ids = await myTenantIds(a, me);
  if (!ids.length) return { rooms: [], submissions: [] };
  const { data: tenants } = await a
    .from("tenants")
    .select("id, room_id, move_in_date, rooms(room_number, properties(name))")
    .in("id", ids);
  const rooms = [];
  for (const t of (tenants ?? []) as any[]) {
    const { data: last } = await a
      .from("meter_readings")
      .select("reading, reading_date")
      .eq("room_id", t.room_id)
          .gte("reading_date", t.move_in_date)
      .order("reading_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    rooms.push({
      tenant_id: t.id,
      room: t.rooms?.room_number,
      property: t.rooms?.properties?.name,
      last: last ? { reading: Number(last.reading), date: last.reading_date } : null,
    });
  }
  const { data: subs } = await a
    .from("meter_submissions")
    .select(
      "id, tenant_id, reading, approved_reading, status, landlord_note, created_at, decided_at",
    )
    .in("tenant_id", ids)
    .order("created_at", { ascending: false })
    .limit(30);
  return { rooms, submissions: subs ?? [] };
}

export async function meterSubmit(me: string, body: Record<string, unknown>) {
  const a = await admin();
  const t = await assertTenant(a, me, uuid(body.tenant_id));
  const reading = Number(body.reading);
  if (body.reading==null || !/^\d+(?:\.\d{1,2})?$/.test(String(body.reading)) || !Number.isFinite(reading) || reading < 0 || reading > 9_999_999.99)
    throw new Error("Enter the meter reading as a number.");
  const { data: last } = await a
    .from("meter_readings")
    .select("reading")
    .eq("room_id", t.room_id)
    .order("reading_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (last && reading < Number(last.reading))
    throw new Error(`Reading can't be lower than the last one (${Number(last.reading)}).`);
  const { data: pending } = await a
    .from("meter_submissions")
    .select("id")
    .eq("tenant_id", t.id)
    .eq("room_id", t.room_id)
    .eq("status", "pending")
    .maybeSingle();
  if (pending) throw new Error("Your previous reading is still waiting for the owner's approval.");
  let photo_path: string | null = null;
  const b64 = typeof body.photo_base64 === "string" ? body.photo_base64 : "";
  if (b64) {
    if (b64.length > 4_600_000) throw new Error("Photo is too large. Crop closely around the digits.");
    const bytes=Buffer.from(b64,"base64");
    let clear=false;
    try{
      const {checkMeterPhoto}=await import("./tenant-meter-ocr.server");
      clear=await checkMeterPhoto(bytes,reading);
    }catch{
      throw new Error("Photo verification is temporarily unavailable. Please retry.");
    }
    if(!clear)throw new Error("Take a clear close-up of just the meter digits. Check the number and decimal point and try again.");
    const path = `${t.owner_id}/${t.room_id}/tenant-${Date.now()}.jpg`;
    const { error } = await a.storage
      .from("meter-photos")
      .upload(path, Buffer.from(b64, "base64"), { contentType: "image/jpeg", upsert: false });
    if (!error) photo_path = path;
  }
  if (!photo_path) throw new Error("Meter ki photo zaroori hai taaki owner number check kar sake.");
  const { error } = await a.from("meter_submissions").insert({
    tenant_id: t.id,
    room_id: t.room_id,
    owner_id: t.owner_id,
    submitted_by: me,
    reading,
    photo_path,
    note: str(body.note, 300) || null,
  });
  if (error) throw new Error("Couldn't submit. Please try again.");
  try {
    await a.from("myr_notifications").insert({
      user_id: t.owner_id,
      kind: "meter_submitted",
      title: "Meter reading to approve",
      body: `${t.name} submitted a meter reading (${reading}). Approve it so it's used in the bill.`,
      link: "/meters",
    });
  } catch {
    /* best-effort */
  }
  return { ok: true };
}

export async function setMyName(me: string, name: string) {
  const a = await admin();
  const n = name.trim().slice(0, 80);
  if (n.length < 2) throw new Error("Enter your name.");
  const {error}=await a.from("tenant_contacts").update({ full_name: n }).eq("id", me).select("id").single();
  if(error) throw Error("Could not save your tenant profile.");
  return { ok: true };
}

// ---------- my stay: tenancy details, landlord contact, deposit, usage, notice ----------
export async function myStay(me: string) {
  const a = await admin();
  const ids = await myTenantIds(a, me);
  if (!ids.length) return { stays: [] };
  const { data: tenants } = await a
    .from("tenants")
    .select(
      "id, name, move_in_date, rent_share, persons, owner_id, room_id, rooms(room_number, rent_amount, properties(name, address, myr_address, city, myr_city))",
    )
    .in("id", ids);
  const stays = [];
  for (const t of (tenants ?? []) as any[]) {
    const [{ data: landlord }, { data: dep }, { data: reads }, { data: notice }] =
      await Promise.all([
        a
          .from("profiles")
          .select("full_name, business_name, mobile, phone")
          .eq("id", t.owner_id)
          .maybeSingle(),
        a
          .from("deposits")
          .select("amount_held, amount_deducted, amount_refunded, status, deduction_reason")
          .eq("tenant_id", t.id)
          .maybeSingle(),
        a
          .from("meter_readings")
          .select("reading, reading_date")
          .eq("room_id", t.room_id)
          .gte("reading_date", t.move_in_date)
          .order("reading_date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(7),
        a
          .from("activity_log")
          .select("created_at, metadata")
          .eq("user_id", me)
          .eq("action", "notice_requested")
          .eq("target_id", t.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
    const list = ((reads ?? []) as Array<{ reading: number; reading_date: string }>)
      .map((r) => ({ reading: Number(r.reading), date: r.reading_date }))
      .reverse();
    const usage = list
      .slice(1)
      .map((r, i) => ({ date: r.date, units: Math.max(0, r.reading - list[i].reading) }));
    stays.push({
      room_id: t.room_id as string,
      tenant_id: t.id as string,
      name: t.name as string,
      move_in_date: t.move_in_date as string,
      rent_share: t.rent_share != null ? Number(t.rent_share) : null,
      persons: t.persons as number,
      room: t.rooms?.room_number as string,
      rent: Number(t.rooms?.rent_amount ?? 0),
      property: t.rooms?.properties?.name as string,
      address: (t.rooms?.properties?.myr_address || t.rooms?.properties?.address || "") as string,
      city: (t.rooms?.properties?.myr_city || t.rooms?.properties?.city || "") as string,
      landlord: {
        name: landlord?.business_name || landlord?.full_name || "Owner",
        mobile: landlord?.mobile || landlord?.phone || null,
      },
      deposit: dep
        ? {
            held: Number(dep.amount_held),
            deducted: Number(dep.amount_deducted),
            refunded: Number(dep.amount_refunded),
            status: dep.status as string,
            reason: dep.deduction_reason as string | null,
          }
        : null,
      usage,
      notice: notice
        ? {
            at: notice.created_at as string,
            moveOut: (notice.metadata as any)?.move_out_date as string | null,
          }
        : null,
    });
  }
  return { stays };
}

export async function requestNotice(me: string, body: Record<string, unknown>) {
  const a = await admin();
  const t = await assertTenant(a, me, uuid(body.tenant_id));
  const moveOut = str(body.move_out_date, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(moveOut) || Number.isNaN(Date.parse(moveOut)))
    throw new Error("Enter the move-out date as YYYY-MM-DD.");
  if (Date.parse(moveOut) < Date.now() - 86_400_000)
    throw new Error("Move-out date can't be in the past.");
  const { data: recent } = await a
    .from("activity_log")
    .select("id")
    .eq("user_id", me)
    .eq("action", "notice_requested")
    .eq("target_id", t.id)
    .gt("created_at", new Date(Date.now() - 7 * 86_400_000).toISOString())
    .limit(1);
  if (recent?.length) throw new Error("You already sent a notice this week.");
  const reason = str(body.reason, 300);
  await a.from("activity_log").insert({
    user_id: me,
    action: "notice_requested",
    target_type: "tenant",
    target_id: t.id,
    metadata: { move_out_date: moveOut, reason },
  });
  await a.from("myr_notifications").insert({
    user_id: t.owner_id,
    kind: "notice_requested",
    title: "Tenant gave notice",
    body: `${t.name} plans to move out on ${moveOut}.${reason ? ` Reason: ${reason}` : ""}`,
    link: "/tenants",
  });
  return { ok: true };
}

export async function deleteAccount(me: string, confirm: string) {
  if (confirm !== "DELETE") throw new Error("Type DELETE to confirm.");
  const a = await admin();
  const { error } = await a.auth.admin.deleteUser(me);
  if (error) throw new Error("Couldn't delete the account. Please try again.");
  return { ok: true };
}

// ---------- notification settings ----------
const PREF_KEYS = [
  "push_enabled",
  "rent",
  "bookings",
  "maintenance",
  "roommate",
  "account",
] as const;
export async function getPrefs(me: string) {
  const a = await admin();
  const { data } = await a.from("notification_prefs").select("*").eq("user_id", me).maybeSingle();
  const { DEFAULT_PREFS } = await import("./push");
  return { prefs: { ...DEFAULT_PREFS, ...(data ?? {}) } };
}
export async function savePrefs(me: string, body: Record<string, unknown>) {
  const a = await admin();
  const row: Record<string, unknown> = { user_id: me, updated_at: new Date().toISOString() };
  for (const k of PREF_KEYS) if (typeof body[k] === "boolean") row[k] = body[k];
  const hr = (v: unknown) =>
    v === null
      ? null
      : Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 23
        ? (v as number)
        : undefined;
  if ("quiet_start" in body || "quiet_end" in body) {
    const qs = hr(body.quiet_start),
      qe = hr(body.quiet_end);
    if (qs === undefined || qe === undefined) throw new Error("Invalid quiet hours.");
    row.quiet_start = qs;
    row.quiet_end = qe;
  }
  if (Number.isInteger(body.tz_offset_min) && Math.abs(body.tz_offset_min as number) <= 840)
    row.tz_offset_min = body.tz_offset_min;
  const { error } = await a.from("notification_prefs").upsert(row, { onConflict: "user_id" });
  if (error) throw new Error("Couldn't save settings. Please try again.");
  return getPrefs(me);
}
