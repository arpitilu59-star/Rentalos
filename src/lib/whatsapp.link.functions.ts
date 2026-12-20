import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const getMyWhatsAppLink = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .handler(async ({context}) => (await import("./whatsapp/profile-link.server")).profileLinkStatus(context.userId));

export const pairWhatsAppChat = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({phone:z.string().max(40)}).parse(v))
  .handler(async ({context,data}) => (await import("./whatsapp/pairing.server")).startChatPairing(context.userId,data.phone));

export const startWhatsAppLink = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({phone:z.string().max(40)}).parse(v))
  .handler(async ({context,data}) => (await import("./whatsapp/profile-link.server")).startProfileLink(context.userId,data.phone));

export const confirmWhatsAppLink = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({challenge:z.string().uuid(),code:z.string().regex(/^\d{6}$/)}).parse(v))
  .handler(async ({context,data}) => (await import("./whatsapp/profile-link.server")).confirmProfileLink(context.userId,data.challenge,data.code));

export const setWhatsAppOptIn = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({optedIn:z.boolean()}).parse(v))
  .handler(async ({context,data}) => (await import("./whatsapp/profile-link.server")).setProfileLinkConsent(context.userId,data.optedIn));

export const unlinkWhatsApp = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .handler(async ({context}) => (await import("./whatsapp/profile-link.server")).removeProfileLink(context.userId));
