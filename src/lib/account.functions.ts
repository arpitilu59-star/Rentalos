import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const RoleSchema = z.object({ role: z.enum(["landlord", "tenant"]) });

/** Enroll the signed-in account in its chosen portal. */
export const claimRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => RoleSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: res, error } = await supabase.rpc("claim_primary_role", { _role: data.role });
    if (error) throw new Error(error.message);
    return { ok: true as const, role: res as string };
  });

export const getMyRole = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase.rpc("current_user_role");
    return { role: (data as string | null) ?? null };
  });

export const deleteMyAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input)=>z.object({password:z.string().optional(),schedule:z.boolean().optional()}).strict().parse(input))
  .handler(async ({ data, context }) => {
    const { userId, supabase } = context;
    if(data.schedule) return (await import("./account-care.server")).closeAccount(userId,false);
    // Re-auth if password provided (email accounts)
    if (data.password) {
      const { data: u } = await supabase.auth.getUser();
      const email = u.user?.email;
      if (email) {
        const { handlePasswordSignin } = await import("./password-signin.server");
        const verification = await handlePasswordSignin(new Request("https://www.rentalos.in/api/auth/password", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ email, password: data.password }),
        }));
        if (!verification.ok) throw new Error("Could not verify your password. Use email recovery if needed.");
      }
    }
    return (await import("./account-care.server")).closeAccount(userId,true);
  });
