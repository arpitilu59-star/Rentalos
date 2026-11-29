import { z } from "zod";

export const AdditionalCharges = z
  .array(
    z.object({
      label: z.string().trim().min(1, "Enter what you are charging for.").max(80),
      amount: z
        .number()
        .finite()
        .min(0)
        .max(1_000_000)
        .refine(
          (n) => Math.abs(n * 100 - Math.round(n * 100)) < 0.000001,
          "Use at most two decimal places.",
        ),
    }),
  )
  .max(50)
  .superRefine((rows, ctx) => {
    const seen = new Set<string>();
    rows.forEach((row, i) => {
      const name = row.label.toLocaleLowerCase();
      if (seen.has(name))
        ctx.addIssue({
          code: "custom",
          message: "Each charge needs a different name.",
          path: [i, "label"],
        });
      seen.add(name);
    });
  });
export type AdditionalCharge = z.infer<typeof AdditionalCharges>[number];
export const chargesTotal = (rows: readonly AdditionalCharge[] = []) =>
  rows.reduce((sum, row) => sum + Math.round(row.amount * 100), 0) / 100;
