import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// The authenticated account and stored bill determine the recipient, amount and PDF.
export const sendWhatsApp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        billId: z.string().uuid(),
        kind: z.enum(["pdf", "reminder", "receipt"]).default("pdf"),
      })
      .strict()
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { sendOwnerBill } = await import("./whatsapp/bill-delivery.server");
    return sendOwnerBill(context.userId, data.billId, data.kind);
  });
