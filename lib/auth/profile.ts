import { z } from "zod";
import { distanceKm } from "@/lib/commerce/eta";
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

/** Far enough for any suburb, near enough to catch a location from another city. */
const MAX_KM_FROM_CENTRE = 60;

/** What a person fills in: the same profile plus where to deliver. */
export const accountProfileInput = profileInput
  .extend({
    address: z.string().trim().min(5, "Enter your delivery address.").max(200),
    /** From the browser, if the user shares it. Without it, ETAs use the city centre. */
    location: z.object({ lat: z.number(), lng: z.number() }).nullish(),
  })
  .refine((p) => !p.location || distanceKm(p.location, p.city) <= MAX_KM_FROM_CENTRE, {
    path: ["location"],
    message: "Your location is outside the city you picked.",
  });

export function toProfileRow(
  profile: ProfileInput & { address?: string; location?: { lat: number; lng: number } | null },
) {
  const { lat, lng } = profile.location ?? profile.city;
  return {
    diet: profile.diet,
    allergens: profile.allergens,
    city: profile.city.name,
    addressText: profile.address ?? `City centre, ${profile.city.name}`,
    lat,
    lng,
    defaultBudget: profile.budget ?? null,
  };
}
