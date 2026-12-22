import { z } from "zod";
import { dietEnum } from "@/lib/db/schema";
import { findCity } from "@/lib/geo/cities";
import { ALLERGENS, normalizeAllergens } from "@/lib/guardrails/allergens";

/** Validates a profile and normalises city and allergen spellings. */
export const profileInput = z.object({
  diet: z.enum(dietEnum.enumValues),
  allergens: z
    .array(z.string())
    .default([])
    .transform((words, ctx) => {
      const { allergens, unknown } = normalizeAllergens(words);
      if (unknown.length > 0) {
        ctx.addIssue({
          code: "custom",
          message: `Can't check for: ${unknown.join(", ")}. Supported allergens: ${ALLERGENS.join(", ")}.`,
        });
        return z.NEVER;
      }
      return allergens;
    }),
  city: z.string().transform((name, ctx) => {
    const city = findCity(name);
    if (!city) {
      ctx.addIssue({ code: "custom", message: `Twiggy doesn't deliver in ${name}.` });
      return z.NEVER;
    }
    return city;
  }),
  budget: z.number().int().positive().nullish(),
});

export type ProfileInput = z.output<typeof profileInput>;
