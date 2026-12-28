import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import {
  sendOwnerBill,
  sendRequestedBill,
  dispatchBillReminders,
  sendPartnerCopy,
  reminderDates,
} from "../bill-delivery.server";
import { billingRequest } from "../partner-intents";

const m = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  doc: vi.fn(),
  text: vi.fn(),
  template: vi.fn(),
  roles: vi.fn(),
  approved: vi.fn(),
  pdf: vi.fn(),
  log: vi.fn(),
  mark: vi.fn(),
}));
vi.mock("../db", () => ({ getAdmin: async () => ({ from: m.from, rpc: m.rpc }) }));
vi.mock("../profile-link.server", () => ({ chatRoles: m.roles }));
vi.mock("../template-setup.server", () => ({ approvedBillTemplate: m.approved }));
vi.mock("../meta-client", () => ({
  sendTemplateMessage: m.template,
  sendTextMessage: m.text,
  sendBillDocument: m.doc,
  isMetaConfigured: () => true,
}));
vi.mock("../../pdf", () => ({ generateBillPdfBytes: m.pdf }));
const id = "abcdef12-0921-4fff-bddd-aaaaaaaaaaaa",
  phone = "+919000000111";
const user = "tenant",
  owner = "owner";
const time = "2026-12-22T06:00:00Z";
function fixture() {
  return {
    bills: {
      id,
      owner_id: owner,
      tenant_id: "r1",
      room_id: "09",
      status: "partial",
      amount_paid: 2000,
      total_amount: 6000,
      due_date: "2026-12-22",
      tenants: { owner_id: owner, active: true, room_id: "09", tenant_user_id: user },
      rooms: { room_number: "09", owner_id: owner, properties: { owner_id: owner } },
      reminders_paused_until: "",
    },
    whatsapp_links: {
      verified: true,
      opted_in: true,
      phone_e164: phone,
      chat_started_at: time,
      last_inbound_at: time,
    },
    notification_prefs: { rent: true },
    whatsapp_messages: {
      event_type: "bill_notice:" + id,
      created_at: "2026-12-19T06:00:00Z",
      status: "delivered",
    },
    payments: [] as object[],
    profiles: {},
  };
}
let rows = fixture();
const slots = new Set();
beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date(time));
  slots.clear();
  rows = fixture();
  m.roles.mockResolvedValue(["tenant"]);
  m.pdf.mockResolvedValue(new Uint8Array([1, 2]));
  for (const fn of [m.doc, m.text, m.template])
    fn.mockResolvedValue({ ok: true, id: "message", mocked: false });
  m.rpc.mockImplementation(async (name, args) => {
    if (name === "claim_automation_slot") {
      const k = JSON.stringify(args);
      if (slots.has(k)) return { data: false };
      slots.add(k);
    }
    return { data: true };
  });
  m.from.mockImplementation((table: keyof typeof rows) => {
    const obj = rows[table];
    const q: any = {};
    for (const k of ["eq", "select", "order", "limit", "in", "neq", "like", "not", "gt", "gte"])
      q[k] = () => q;
    q.then = (done: Function) => done({ data: Array.isArray(obj) ? obj : [obj] });
    q.maybeSingle = async () => ({ data: obj });
    q.insert = async (payload: unknown) => {
      m.log(payload);
      return {};
    };
    q.update = (payload: unknown) => {
      m.mark(payload);
      return q;
    };
    return q;
  });
});
afterEach(() => vi.useRealTimers());

describe("RentalOS bill delivery", () => {
  it("uses the tenant link, never an entered phone, and deduplicates repeats", async () => {
    const r = await sendOwnerBill(owner, id);
    expect(r.accepted).toBe(true);
    expect(m.doc).toHaveBeenCalledWith(phone, new Uint8Array([1, 2]), "abcdef12", undefined);
    expect(m.log).toHaveBeenCalledWith(
      expect.objectContaining({ event_type: "bill_pdf:" + id, status: "sent", user_id: user }),
    );
    expect(m.mark).toHaveBeenCalledOnce();
    expect((await sendOwnerBill(owner, id)).accepted).toBe(false);
    expect(m.doc).toHaveBeenCalledOnce();
  });
  it.each([
    "wrong owner",
    "wrong room",
    "unverified",
    "alerts off",
    "paused",
    "wrong role",
    "ended",
    "rent off",
    "changed",
  ] as const)("blocks %s", async (reason) => {
    if (reason === "wrong room") rows.bills.tenants.room_id = "099";
    if (reason === "unverified") rows.whatsapp_links.verified = false;
    if (reason === "alerts off") rows.whatsapp_links.opted_in = false;
    if (reason === "paused") rows.whatsapp_links.chat_started_at = "";
    if (reason === "wrong role") m.roles.mockResolvedValue(["landlord"]);
    if (reason === "ended") rows.bills.tenants.active = false;
    if (reason === "rent off") rows.notification_prefs.rent = false;
    const r = await sendOwnerBill(
      reason === "wrong owner" ? "bad" : owner,
      id,
      "pdf",
      reason === "changed" ? "old" : undefined,
    );
    expect(r.accepted).toBe(false);
    expect(m.doc).not.toHaveBeenCalled();
  });
  it("does not mark a mock acceptance as sent", async () => {
    m.doc.mockResolvedValue({ ok: true, id: "fake", mocked: true });
    expect((await sendOwnerBill(owner, id)).accepted).toBe(false);
    expect(m.mark).not.toHaveBeenCalled();
  });
  it("uses a document template outside a session when approved", async () => {
    rows.whatsapp_links.last_inbound_at = "2026-12-18";
    const template = { name: "rentalos_bill_pdf_v1", language: "en" };
    m.approved.mockResolvedValue(template);
    await sendOwnerBill(owner, id);
    expect(m.doc).toHaveBeenCalledWith(phone, expect.anything(), "abcdef12", template);
  });
  it("a notice alone is not delivery, a matching tenant reply can request the PDF", async () => {
    rows.whatsapp_links.last_inbound_at = "2026-12-18";
    m.approved.mockImplementation(async (k) =>
      k === "notice" ? { name: "rentalos_new_bill", language: "en" } : null,
    );
    await sendOwnerBill(owner, id);
    expect(m.template).toHaveBeenCalledWith(
      phone,
      "rentalos_new_bill",
      ["abcdef12", expect.stringContaining("PDF abcdef12")],
      "en",
    );
    expect(m.mark).not.toHaveBeenCalled();
    expect(m.doc).not.toHaveBeenCalled();
    rows.whatsapp_links.last_inbound_at = time;
    expect((await sendRequestedBill("other", phone, "abcdef12")).accepted).toBe(false);
    expect((await sendRequestedBill(user, "+919999999999", "abcdef12")).accepted).toBe(false);
    expect((await sendRequestedBill(user, phone, "abcdef12")).accepted).toBe(true);
    expect(m.doc).toHaveBeenCalledOnce();
  });
  it("an owner copy never starts tenant reminders", async () => {
    m.roles.mockResolvedValue(["landlord"]);
    expect((await sendPartnerCopy(owner, phone, id)).accepted).toBe(true);
    expect(m.mark).not.toHaveBeenCalled();
  });
  it("sends one approved reminder after a read PDF when the chat window has expired", async () => {
    rows.whatsapp_messages.event_type = "bill_pdf:" + id;
    rows.whatsapp_messages.status = "read";
    rows.bills.due_date = "2026-12-19";
    rows.whatsapp_links.last_inbound_at = "2026-12-18";
    const template = { name: "rentalos_rent_reminder_v1", language: "en" };
    m.approved.mockImplementation(async (kind) => (kind === "reminder" ? template : null));
    const results = await Promise.all([dispatchBillReminders(), dispatchBillReminders()]);
    expect(results.map((r) => r.sent).sort()).toEqual([0, 1]);
    expect(m.template).toHaveBeenCalledOnce();
    expect(m.template).toHaveBeenCalledWith(
      phone,
      template.name,
      ["abcdef12", "INR 4000.00", "2026-12-19"],
      "en",
    );
    expect(m.text).not.toHaveBeenCalled();
    expect(m.log).toHaveBeenCalledWith(
      expect.objectContaining({ event_type: "bill_reminder:" + id, template: template.name }),
    );
  });
  it("reminds only once across the scheduler and manual button, using actual outstanding amount", async () => {
    expect((await dispatchBillReminders()).sent).toBe(1);
    expect(m.text).toHaveBeenCalledWith(phone, expect.stringContaining("INR 4000.00"));
    expect(m.rpc).toHaveBeenCalledWith("finish_automation_slot",expect.objectContaining({_detail:{event:"bill_reminder",trigger:"scheduled"}}));
    expect((await sendOwnerBill(owner, id, "reminder")).accepted).toBe(false);
    expect(m.text).toHaveBeenCalledOnce();
  });
  it.each([
    "paid",
    "paused",
    "proof",
    "not delivered",
    "too soon",
    "not due",
    "no plan",
    "expired chat",
  ] as const)("does not remind when %s", async (reason) => {
    if (reason === "paid") rows.bills.amount_paid = 6000;
    if (reason === "paused") rows.bills.reminders_paused_until = "2026-12-22";
    if (reason === "proof") rows.payments = [{}];
    if (reason === "not delivered") rows.whatsapp_messages.status = "sent";
    if (reason === "too soon") rows.whatsapp_messages.created_at = time;
    if (reason === "not due") rows.bills.due_date = "2026-12-24";
    if (reason === "no plan") m.rpc.mockResolvedValue({ data: false });
    if (reason === "expired chat") rows.whatsapp_links.last_inbound_at = "2026-11-20";
    expect((await dispatchBillReminders()).sent).toBe(0);
    expect(m.text).not.toHaveBeenCalled();
    expect(m.template).not.toHaveBeenCalled();
  });
  it("uses IST dates and shows verified payment totals", async () => {
    expect(reminderDates(Date.parse("2026-12-21T19:00:00Z"))[3]).toBe("2026-12-22");
    await sendOwnerBill(owner, id, "receipt");
    expect(m.text).toHaveBeenCalledWith(phone, expect.stringContaining("INR 2000.00 received"));
  });
});
it.each([
  ["Room 09 ka bill tenant ko bhej do", "pdf"],
  ["please send me room 09 pdf", "copy"],
  ["09 wale ko reminder bej dena", "reminder"],
  ["09 wale ko kiraya yaad dila do", "reminder"],
  ["Room 09 payment receipt share karo", "receipt"],
  ["कमरा ०९ का बिल किरायेदार को भेज दो", "pdf"],
  ["usko reminder mat bhejna", undefined],
  ["payment reminder bheja kya", undefined],
  ["09 ka bill muje bej", undefined],
  ["nhi bhejna tenant ko pdf", undefined],
])("classifies %s without writing", (s, k) => expect(billingRequest(s!)).toBe(k));
