import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const getMyWhatsAppLink = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .handler(async ({context}) => (await import("./whatsapp/profile-link.server")).profileLinkStatus(context.userId));

export const setWhatsAppOptIn = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v) => z.object({optedIn:z.boolean()}).parse(v))
  .handler(async ({context,data}) => (await import("./whatsapp/profile-link.server")).setProfileLinkConsent(context.userId,data.optedIn));

export const unlinkWhatsApp = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .handler(async ({context}) => (await import("./whatsapp/profile-link.server")).removeProfileLink(context.userId));
