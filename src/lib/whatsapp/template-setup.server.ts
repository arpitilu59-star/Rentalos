// Fixed, non-promotional templates. The operator can request review, never supply
// message content or recipients. No customer data is involved in this operation.
import accessTemplate from "../../../docs/tenant-access-template.json";
import inviteTemplate from "../../../docs/pg-invite-template.json";

type Template = { components?: { type: string; buttons?: {type: string; url?: string}[] }[]; name: string; language: string; category: string; status: string };
type Purpose = "pdf" | "reminder" | "receipt" | "auth" | "notice";
const names = {
  pdf: "rentalos_bill_pdf_v1",
  reminder: "rentalos_rent_reminder_v1",
  receipt: "rentalos_payment_receipt_v1",
  auth: "rentalos_verify_code",
  notice: "rentalos_new_bill",
} as const;
const failure = (err: unknown) =>
  err instanceof Error && /^META_\d+_\d+$/.test(err.message) ? err.message : "UNAVAILABLE";
async function graph(path: string, body?: object | ArrayBuffer) {
  const token = process.env.META_WHATSAPP_ACCESS_TOKEN;
  if (!token || !/^\d+$/.test(process.env.META_WHATSAPP_WABA_ID ?? ""))
    throw Error("Not configured");
  const binary = body instanceof ArrayBuffer;
  const headers: Record<string, string> = {
    Authorization: (binary ? "OAuth " : "Bearer ") + token,
  };
  if (binary) headers.file_offset = "0";
  if (body) headers["Content-Type"] = binary ? "application/octet-stream" : "application/json";
  const res = await fetch(
    "https://graph.facebook.com/" + (process.env.META_GRAPH_API_VERSION || "v25.0") + "/" + path,
    {
      headers,
      method: body ? "POST" : "GET",
      body: binary ? body : body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(9000),
    },
  );
  const data = await res.json();
  if (!res.ok || data.error)
    throw Error(
      "META_" +
        Number(data.error?.code || res.status) +
        "_" +
        Number(data.error?.error_subcode || 0),
    );
  return data;
}
let cache: { expires: number; rows: Template[] } | undefined;
async function inventory(force = false): Promise<Template[]> {
  if (!force && cache && cache.expires > Date.now()) return cache.rows;
  const list = await graph(
    process.env.META_WHATSAPP_WABA_ID +
      "/message_templates?fields=name,status,category,language,components&limit=100",
  );
  if (!Array.isArray(list.data)) throw Error("Unavailable");
  cache = { expires: Date.now() + 300000, rows: list.data };
  return list.data;
}
function validInviteButtons(t: Template, expected: string) {
  const buttons = t.components?.find((part) => part.type === "BUTTONS")?.buttons;
  return buttons?.length === 2 && buttons[0].type === "URL" &&
    buttons[0].url === expected && buttons[1].type === "QUICK_REPLY";
}
export async function pgTemplateReady() {
  try {
    return (await inventory()).some(
      (t) =>
        t.name === "rentalos_tenant_invite_v1" &&
        t.status === "APPROVED" &&
        t.category === "UTILITY" &&
        t.language === "hi" && validInviteButtons(t,"https://www.rentalos.in/join/#{{1}}"),
    );
  } catch {
    return false;
  }
}
export async function approvedBillTemplate(purpose: Exclude<Purpose, "auth">) {
  const name = names[purpose];
  try {
    const match = (await inventory()).find(
      (x) =>
        x.name === name &&
        x.category === "UTILITY" &&
        x.status === "APPROVED" &&
        (x.language === "en" || x.language === "en_US"),
    );
    return match ? { name, language: match.language } : null;
  } catch {
    // A messaging-only access token cannot read template management data.
    const language = process.env["META_TEMPLATE_LANGUAGE_" + name.toUpperCase()];
    if (purpose === "notice" && (language === "en" || language === "en_US"))
      return { name, language };
    return null;
  }
}
async function exampleDocument() {
  const { default: jsPDF } = await import("jspdf");
  const pdf = new jsPDF();
  pdf.text(
    [
      "RentalOS rent bill",
      "Sample only - no payment required",
      "Reference QA123456",
      "Rent INR 6000.00",
      "Balance INR 6000.00",
    ],
    18,
    25,
  );
  const bytes = pdf.output("arraybuffer");
  const session = await graph(
    "app/uploads?file_name=sample.pdf&file_type=application%2Fpdf&file_length=" + bytes.byteLength,
    {},
  );
  if (typeof session.id !== "string" || !session.id.startsWith("upload:"))
    throw Error("No session");
  const file = await graph(session.id, bytes);
  if (!file.h) throw Error("No sample handle");
  return file.h;
}
async function components(p: Exclude<Purpose, "notice">) {
  if (p === "auth")
    return [
      { type: "BODY", add_security_recommendation: true },
      { type: "FOOTER", code_expiration_minutes: 10 },
      { type: "BUTTONS", buttons: [{ type: "OTP", otp_type: "COPY_CODE", text: "Copy code" }] },
    ];
  if (p === "pdf")
    return [
      { type: "HEADER", format: "DOCUMENT", example: { header_handle: [await exampleDocument()] } },
      {
        type: "BODY",
        text: "Your RentalOS rent bill is attached as a PDF. Open Bills in RentalOS to check the current balance and due date.",
      },
    ];
  if (p === "reminder")
    return [
      {
        type: "BODY",
        text: "Payment reminder for your RentalOS rent bill {{1}}. The outstanding balance is {{2}}. The due date is {{3}}. If you have already paid, please check the payment status in RentalOS.",
        example: { body_text: [["QA123456", "INR 6000.00", "10 Jan 2027"]] },
      },
    ];
  return [
    {
      type: "BODY",
      text: "Payment recorded for RentalOS rent bill {{1}}. Total payments received for this bill are {{2}}. The remaining balance is {{3}}. You can review your payment history in RentalOS.",
      example: { body_text: [["QA123456", "INR 4000.00", "INR 2000.00"]] },
    },
  ];
}
// This operation only manages a fixed template. It cannot enqueue or send messages.
export async function accessTemplateReady() {
  return (await inventory()).some(t => t.name === accessTemplate.name && t.language === accessTemplate.language && t.category === "UTILITY" && t.status === "APPROVED" && validInviteButtons(t,"https://www.rentalos.in/tenant-access.html"));
}
export async function reviewInviteTemplate(submit: boolean, existing = false) {
  const template = existing ? accessTemplate : inviteTemplate;
  const { name, language } = template;
  try {
    const found = (await inventory(true)).find(
      (t) => t.name === name && t.language === language,
    );
    if (found) return { [name]: [found.category, language, found.status].join("/") };
    if (!submit) return { [name]: "MISSING" };
    const response = await graph(
      process.env.META_WHATSAPP_WABA_ID + "/message_templates",
      template,
    );
    cache = undefined;
    return { [name]: response.status || "SUBMITTED" };
  } catch (error) {
    return { [name]: failure(error) };
  }
}

export async function checkTemplates(submit: boolean) {
  let rows: Template[];
  try {
    rows = await inventory(true);
  } catch (e) {
    return { inventory: failure(e) };
  }
  const result: Record<string, string> = {};
  if (!submit) {
    // Account-level values only. Never return phone numbers, WABA IDs or credentials.
    for (const field of [
      "whatsapp_business_manager_messaging_limit",
      "business_verification_status",
      "account_review_status",
    ]) {
      try {
        const account = await graph(process.env.META_WHATSAPP_WABA_ID + "?fields=" + field);
        result["rentalos_" + field] = String(account[field] ?? "UNKNOWN");
      } catch (error) {
        result["rentalos_" + field] = failure(error);
      }
    }
    result.rentalos_pg_delivery =
      process.env.RENTALOS_PG_PROVIDER === "meta" && process.env.RENTALOS_PG_TEMPLATE_APPROVED === "true" &&
      process.env.RENTALOS_PG_INVITES_ENABLED === "true" && process.env.META_APP_SECRET && await pgTemplateReady()
        ? "ENABLED" : "OFF";
    result.rentalos_otp_sender =
      process.env.META_OTP_PHONE_NUMBER_ID === process.env.META_WHATSAPP_PHONE_NUMBER_ID
        ? "SAME"
        : "SEPARATE";
    result.rentalos_sms_hook = process.env.SUPABASE_SMS_HOOK_SECRET ? "CONFIGURED" : "MISSING";
  }
  for (const purpose of ["auth", "reminder", "receipt", "pdf", "notice"] as const) {
    const name = names[purpose];
    const existing = rows.find((x) => x.name === name);
    if (existing) {
      result[name] = [existing.category, existing.language, existing.status].join("/");
      continue;
    }
    if (!submit || purpose === "notice") {
      result[name] = "MISSING";
      continue;
    }
    try {
      const response = await graph(process.env.META_WHATSAPP_WABA_ID + "/message_templates", {
        name,
        language: purpose === "auth" ? "en_US" : "en",
        category: purpose === "auth" ? "AUTHENTICATION" : "UTILITY",
        components: await components(purpose),
      });
      result[name] = response.status || "SUBMITTED";
    } catch (e) {
      result[name] = failure(e);
    }
  }
  cache = undefined;
  return result;
}

// The scheduled operation can request one fixed template. It cannot activate
// phone sign-in or send a code. A rejected or uncertain submission needs review.
export async function requestEligibleAuthentication() {
  if (process.env.VERCEL_ENV !== "production") return "OFF";
  const state = await checkTemplates(false);
  if (state[names.auth] !== "MISSING") return state[names.auth] || "UNAVAILABLE";
  if (state.rentalos_business_verification_status?.toLowerCase() !== "verified" ||
      state.rentalos_account_review_status !== "APPROVED" || state.rentalos_otp_sender !== "SAME" ||
      !process.env.META_OTP_PHONE_NUMBER_ID || !process.env.META_OTP_ACCESS_TOKEN ||
      !/^TIER_(2K|2000|10K|10000|100K|100000|UNLIMITED)$/.test(state.rentalos_whatsapp_business_manager_messaging_limit))
    return "WAIT_FOR_ELIGIBILITY";
  const db = await (await import("./db")).getAdmin();
  const slot = {
    _job: "wa_auth_template_review",
    _entity_id: "7ee67058-f918-4474-bb61-41d1a80b3892",
    _period_key: names.auth,
  };
  const claim = await db.rpc("claim_automation_slot", {...slot, _entity_type: "whatsapp"});
  if (claim.error || !claim.data) return "CHECK_PREVIOUS_ATTEMPT";
  let result: string;
  try {
    const created = await graph(process.env.META_WHATSAPP_WABA_ID + "/message_templates", {
      name: names.auth, category: "AUTHENTICATION", language: "en_US",
      components: await components("auth"),
    });
    result = created.status || "SUBMITTED";
  } catch (error) {
    result = failure(error);
  }
  await db.rpc("finish_automation_slot", {...slot,
    _status: ["APPROVED","PENDING","SUBMITTED"].includes(result) ? "completed" : "failed",
    _detail: {result},
  });
  return result;
}
