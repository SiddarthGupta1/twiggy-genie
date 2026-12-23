import { eq, getTableColumns } from "drizzle-orm";
import type { AuthedUser } from "@/lib/auth/tokens";
import type { Db } from "@/lib/db/client";
import { dishes, restaurants } from "@/lib/db/schema";
import { allergenConflicts, normalizeAllergens } from "@/lib/guardrails/allergens";
import { dietAllows } from "@/lib/guardrails/diet";
import { CommerceError, type ErrorCode } from "./errors";

export const CUISINES = [
  "Biryani",
  "Chinese",
  "Desserts",
  "Healthy",
  "North Indian",
  "Seafood",
  "South Indian",
  "Street Food",
] as const;

const allRestaurantColumns = getTableColumns(restaurants);

/** Every restaurant column except the untrusted ones, so raw text can't leak by accident. */
export const restaurantColumns = {
  id: allRestaurantColumns.id,
  name: allRestaurantColumns.name,
  city: allRestaurantColumns.city,
  cuisine: allRestaurantColumns.cuisine,
  description: allRestaurantColumns.description,
  lat: allRestaurantColumns.lat,
  lng: allRestaurantColumns.lng,
  rating: allRestaurantColumns.rating,
  openHours: allRestaurantColumns.openHours,
  isOpen: allRestaurantColumns.isOpen,
  priceBand: allRestaurantColumns.priceBand,
};

export type Restaurant = Omit<typeof restaurants.$inferSelect, "descriptionRaw" | "injectionFlag">;
export type Dish = typeof dishes.$inferSelect;
export type Block = { code: ErrorCode; message: string };

export async function findRestaurant(db: Db, id: string): Promise<Restaurant> {
  const [row] = await db.select(restaurantColumns).from(restaurants).where(eq(restaurants.id, id));
  if (!row) throw new CommerceError("NOT_FOUND", `There is no restaurant with id ${id}.`);
  return row;
}

/** Turns request-level allergen words into dataset allergens, refusing any we can't check. */
export function parseAvoid(words: readonly string[]): string[] {
  const { allergens, unknown } = normalizeAllergens(words);
  if (unknown.length > 0) {
    throw new CommerceError(
      "INVALID_INPUT",
      `Twiggy has no allergen data for ${unknown.join(", ")}, so it can't promise a safe dish.`,
    );
  }
  return allergens;
}

/** Why this restaurant can't take an order from this user, or null if it can. */
export function restaurantBlock(user: AuthedUser, restaurant: Restaurant): Block | null {
  if (restaurant.city !== user.city) {
    return {
      code: "NOT_DELIVERABLE",
      message: `${restaurant.name} is in ${restaurant.city} and can't deliver to ${user.city}.`,
    };
  }
  if (!restaurant.isOpen) {
    return {
      code: "RESTAURANT_CLOSED",
      message: `${restaurant.name} is closed and can't take orders. Choose another restaurant.`,
    };
  }
  return null;
}

/** Why this user must not be served this dish, or null if it is safe. */
export function dishBlock(
  user: Pick<AuthedUser, "diet" | "allergens">,
  dish: Pick<Dish, "name" | "vegType" | "jainFriendly" | "allergens">,
  extraAvoid: readonly string[] = [],
): Block | null {
  if (!dietAllows(user.diet, dish)) {
    return {
      code: "DIET_BLOCKED",
      message: `${dish.name} isn't allowed on a ${user.diet} diet. Choose another dish.`,
    };
  }
  const conflicts = allergenConflicts(dish.allergens, [...user.allergens, ...extraAvoid]);
  if (conflicts.length > 0) {
    return {
      code: "ALLERGEN_BLOCKED",
      message: `${dish.name} contains ${conflicts.join(" and ")}, which is on the avoid list. Choose another dish.`,
    };
  }
  return null;
}
