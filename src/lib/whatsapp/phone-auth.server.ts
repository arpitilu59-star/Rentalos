import { Webhook } from "standardwebhooks";
import { z } from "zod";
import { isMetaConfigured, sendVerificationCode } from "./meta-client";

export function phoneLoginReady() {
  return (
    process.env.WHATSAPP_PHONE_LOGIN_ENABLED === "true" &&
    isMetaConfigured() &&
    Boolean(process.env.META_WHATSAPP_AUTH_TEMPLATE && process.env.SUPABASE_SMS_HOOK_SECRET)
  );
}

const payloadSchema = z.object({
  sms: z.object({
    otp: z.string().regex(/^\d{6}$/),
    phone: z.string().regex(/^\+?[1-9]\d{7,14}$/),
  }),
});

export async function handlePhoneHook(request: Request) {
  if (request.method !== "POST")
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  if (!phoneLoginReady()) return new Response(null, { status: 503 });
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
  const sent = await sendVerificationCode(parsed.data.sms.phone, parsed.data.sms.otp);
  return sent.ok && !sent.mocked ? Response.json({}) : new Response(null, { status: 502 });
}
