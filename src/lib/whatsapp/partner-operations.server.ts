import { getAdmin } from "./db";
import { AdditionalCharges, type AdditionalCharge } from "../additional-charges";
import { addMeterReading, decideRequest, meterContext } from "../mobile-landlord.server";
import { checkMeterReading } from "../meter-validation";
import { containsName } from "./partner-intents";
import {
  matchByTitle,
  matchPerson,
  normalizedRoom,
  roomInMessage,
  type Operation,
} from "./partner-operations";

type DB = Awaited<ReturnType<typeof getAdmin>>;
export type PartnerChange =
  | { kind: "rent"; roomId: string; before: number; after: number }
  | { kind: "charge"; roomId: string; before: AdditionalCharge[]; newCharge: AdditionalCharge }
  | {
      kind: "reading";
      roomId: string;
      reading: number;
      date: string;
      last: number | null;
      high: boolean;
    }
  | { kind: "ticket"; id: string; before: string; status: string }
  | { kind: "booking"; id: string; decision: "accept" | "reject"; date?: string; quote: string };
type Preview = { text: string; command?: PartnerChange };
type Room = {
  id: string;
  room_number: string;
  rent_amount: number;
  additional_charges: AdditionalCharge[];
  properties: { name: string } | null;
};
type Booking = {
  id: string;
  tenant_name: string;
  status: string;
  room_id: string;
  rooms: { room_number: string; rent_amount: number } | null;
  offer_status: string | null;
  agreed_rent: number | null;
  offered_rent: number | null;
  counter_rent: number | null;
  properties: { name: string } | null;
};
const bookingFields =
  "id,tenant_name,status,room_id,rooms(room_number,rent_amount),properties(name),offer_status,agreed_rent,offered_rent,counter_rent";
const bookingQuote = (b: Booking) =>
  JSON.stringify([
    b.tenant_name,
    b.room_id,
    b.rooms?.room_number,
    b.properties?.name,
    b.status,
    b.offer_status,
    b.agreed_rent,
    b.rooms?.rent_amount,
    b.offered_rent,
    b.counter_rent,
  ]);
const stale = "Details badal gayi hain. Current details ke saath request dobara bhejein.";
export async function previewOperation(
  db: DB,
  uid: string,
  text: string,
  intent: Operation,
  date: string,
): Promise<Preview> {
  if (intent.kind === "clarify") return { text: intent.text };
  if (intent.kind === "ticket") {
    const { data, error } = await db
      .from("maintenance_tickets")
      .select("id,title,status")
      .eq("owner_id", uid)
      .order("created_at", { ascending: false })
      .limit(101);
    if (error) throw error;
    const matches = matchByTitle(text, data ?? []);
    if (matches.length !== 1 || (data?.length === 101 && !/\bref\s+[a-f0-9]{8}\b/i.test(text)))
      return {
        text: "Shikayat ka poora title ya reference likhein. Reference dekhne ke liye “complaints dikhao” bhejein.",
      };
    const row = matches[0];
    if (row.status === intent.status)
      return { text: row.title + " pehle se " + intent.status + " hai." };
    return {
      text: row.title + " · " + row.status + " → " + intent.status,
      command: { kind: "ticket", id: row.id, before: row.status, status: intent.status },
    };
  }
  if (intent.kind === "booking") {
    const { data, error } = await db
      .from("bookings")
      .select(bookingFields)
      .eq("landlord_id", uid)
      .eq("status", "pending")
      .limit(101);
    if (error) throw error;
    const pending = (data ?? []) as unknown as Booking[];
    const room = roomInMessage(text);
    const ref = /\bref\s+([a-f0-9]{8})\b/i.exec(text)?.[1]?.toLowerCase();
    const candidates = pending.filter(
      (r) => !room || normalizedRoom(r.rooms?.room_number ?? "") === normalizedRoom(room),
    );
    const matches = ref
      ? candidates.filter((r) => r.id.startsWith(ref))
      : matchPerson(
          text,
          candidates.map((r) => ({ ...r, name: r.tenant_name })),
        );
    if (matches.length !== 1 || pending.length > 100)
      return {
        text: "Pending booking ka poora tenant naam aur room likhein. “Booking requests dikhao” se reference dekh sakte hain.",
      };
    const b = matches[0];
    const description =
      b.tenant_name + " · " + (b.properties?.name ?? "") + " · Room " + b.rooms?.room_number;
    const details =
      intent.decision === "accept"
        ? "Accept booking · Move-in " +
          intent.date +
          " · Monthly rent ₹" +
          (b.agreed_rent ?? b.rooms?.rent_amount)
        : "Reject booking";
    return {
      text: description + "\n" + details,
      command: {
        kind: "booking",
        id: b.id,
        decision: intent.decision,
        date: intent.date,
        quote: bookingQuote(b),
      },
    };
  }
  const { data, error } = await db
    .from("rooms")
    .select("id,room_number,rent_amount,additional_charges,properties(name)")
    .eq("owner_id", uid)
    .ilike("room_number", intent.room)
    .limit(101);
  if (error) throw error;
  const matches = (data ?? []) as unknown as Room[];
  const named = matches.filter((r) => r.properties?.name && containsName(text, r.properties.name));
  const rooms = named.length ? named : matches;
  if (matches.length > 100 || rooms.length !== 1)
    return {
      text: matches.length
        ? "Is number ke kai rooms hain. Property ka poora naam bhi likhein."
        : "Is number ka room nahi mila.",
    };
  const r = rooms[0],
    label = (r.properties?.name ?? "") + " · Room " + r.room_number;
  if (intent.kind === "rent")
    return {
      text: label + "\nRoom ka monthly rent ₹" + r.rent_amount + " → ₹" + intent.amount,
      command: { kind: "rent", roomId: r.id, before: r.rent_amount, after: intent.amount },
    };
  if (intent.kind === "charge") {
    const added = { label: intent.label, amount: intent.amount };
    const parsed = AdditionalCharges.safeParse([...(r.additional_charges ?? []), added]);
    if (!parsed.success)
      return {
        text: "Is naam ka charge pehle se hai, ya room ki charge limit poori hai. Room ke current charges check karein.",
      };
    return {
      text: label + "\nNaya monthly charge · " + added.label + " · ₹" + added.amount,
      command: {
        kind: "charge",
        roomId: r.id,
        before: r.additional_charges ?? [],
        newCharge: added,
      },
    };
  }
  const ctx = await meterContext(uid, { room_id: r.id });
  const last = ctx.last?.reading ?? null;
  const check = checkMeterReading({
    raw: String(intent.amount),
    prev: last,
    date,
    today: date,
    existingDates: ctx.existingDates,
    typicalDelta: ctx.typicalDelta,
    confirmHigh: true,
  });
  if (!check.ok) return { text: check.errors.join("\n") };
  return {
    text: [
      label,
      "Meter · " + (last ?? "—") + " → " + intent.amount + " · " + date,
      ...check.warnings,
    ].join("\n"),
    command: {
      kind: "reading",
      roomId: r.id,
      reading: intent.amount,
      date,
      last,
      high: check.needsConfirmHigh,
    },
  };
}
export async function applyOperation(db: DB, uid: string, c: PartnerChange): Promise<string> {
  if (c.kind === "booking") {
    const { data, error } = await db
      .from("bookings")
      .select(bookingFields)
      .eq("id", c.id)
      .eq("landlord_id", uid)
      .maybeSingle();
    if (error) throw error;
    if (!data || bookingQuote(data as unknown as Booking) !== c.quote) return stale;
    await decideRequest(uid, { booking_id: c.id, decision: c.decision, move_in_date: c.date });
    return c.decision === "accept" ? "Booking accept ho gayi." : "Booking reject ho gayi.";
  }
  if (c.kind === "reading") {
    const ctx = await meterContext(uid, { room_id: c.roomId });
    if ((ctx.last?.reading ?? null) !== c.last) return stale;
    await addMeterReading(uid, {
      room_id: c.roomId,
      reading: c.reading,
      date: c.date,
      confirm_high: c.high,
    });
    return "Meter reading " + c.reading + " save ho gayi.";
  }
  if (c.kind === "ticket") {
    const { data, error } = await db
      .from("maintenance_tickets")
      .update({
        status: c.status,
        resolved_at: ["resolved", "closed"].includes(c.status) ? new Date().toISOString() : null,
      })
      .eq("id", c.id)
      .eq("owner_id", uid)
      .eq("status", c.before)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    return data ? "Ticket ka status " + c.status + " ho gaya." : stale;
  }
  const change =
    c.kind === "rent"
      ? db.from("rooms").update({ rent_amount: c.after }).eq("rent_amount", c.before)
      : db
          .from("rooms")
          .update({ additional_charges: AdditionalCharges.parse([...c.before, c.newCharge]) })
          .eq("additional_charges", JSON.stringify(c.before));
  const { data, error } = await change
    .eq("id", c.roomId)
    .eq("owner_id", uid)
    .select("id")
    .maybeSingle();
  if (error) throw error;
  return data
    ? c.kind === "rent"
      ? "Room ka rent update ho gaya."
      : "Monthly charge add ho gaya."
    : stale;
}
