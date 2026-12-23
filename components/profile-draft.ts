import type { AuthedUser } from "@/lib/auth/tokens";
import { CITIES } from "@/lib/geo/cities";

type Location = { lat: number; lng: number };

export type ProfileDraft = {
  diet: string;
  allergens: string[];
  city: string;
  address: string;
  budget: number | null;
  location: Location | null;
};

export function draftFrom(profile: AuthedUser): ProfileDraft {
  const city = CITIES.find((c) => c.name === profile.city);
  const isCentre = city?.lat === profile.lat && city?.lng === profile.lng;
  return {
    diet: profile.diet,
    allergens: profile.allergens,
    city: profile.city,
    address: profile.addressText,
    budget: profile.defaultBudget,
    location: isCentre ? null : { lat: profile.lat, lng: profile.lng },
  };
}

export const EMPTY_DRAFT: ProfileDraft = {
  diet: "",
  allergens: [],
  city: "",
  address: "",
  budget: null,
  location: null,
};
