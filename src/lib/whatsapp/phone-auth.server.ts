import { Webhook } from "standardwebhooks";
import { z } from "zod";
import { isVerificationConfigured, sendVerificationCode } from "./meta-client";

// Supabase uses the SMS channel for a custom signed hook, and the WhatsApp
// channel for an explicitly provisioned Twilio WhatsApp provider.
export function phoneChannel(): "sms" | "whatsapp" {
  return process.env.RENTALOS_OTP_PROVIDER === "supabase_twilio" ? "whatsapp" : "sms";
}
export function phoneLoginReady() {
  if (
    process.env.RENTALOS_OTP_PROVIDER &&
    !["meta", "supabase_twilio"].includes(process.env.RENTALOS_OTP_PROVIDER)
  )
    return false;
  if (phoneChannel() === "whatsapp")
    return (
      process.env.WHATSAPP_PHONE_LOGIN_ENABLED === "true" &&
      process.env.RENTALOS_TWILIO_WHATSAPP_READY === "true"
    );
  return (
    process.env.WHATSAPP_PHONE_LOGIN_ENABLED === "true" &&
    isVerificationConfigured() &&
    Boolean(process.env.SUPABASE_SMS_HOOK_SECRET)
  );
}

const phone = z.string().regex(/^\+?[1-9]\d{7,14}$/);
const payloadSchema = z.object({
  user: z
    .object({
      phone: z.string().optional(),
      phone_change: z.string().optional(),
      new_phone: z.string().optional(),
    })
    .optional(),
  sms: z.object({
    otp: z.string().regex(/^\d{6}$/),
    phone: phone.optional(),
  }),
});

export async function handlePhoneHook(request: Request) {
  if (request.method !== "POST")
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  if (phoneChannel() !== "sms" || !phoneLoginReady()) return new Response(null, { status: 503 });
  const body = await request.text();
  if (body.length > 65536) return new Response(null, { status: 413 });
  let event: unknown;
  try {
    const key = process.env.SUPABASE_SMS_HOOK_SECRET!.replace(/^v1,whsec_/, "whsec_");
    event = new Webhook(key).verify(body, Object.fromEntries(request.headers));
  } catch {
    return new Response(null, { status: 401 });
  }
  const parsed = payloadSchema.safeParse(event);
  if (!parsed.success) return new Response(null, { status: 400 });
  const { user, sms } = parsed.data;
  // Older hook payloads provide only the account phone. A pending change needs an explicit recipient.
  const destination = phone.safeParse(
    sms.phone ?? (user?.phone_change || user?.new_phone ? undefined : user?.phone),
  );
  if (!destination.success) return new Response(null, { status: 400 });
  const sent = await sendVerificationCode(destination.data, sms.otp);
  return sent.ok && !sent.mocked ? Response.json({}) : new Response(null, { status: 502 });
}
