import { eq } from "drizzle-orm";
import { z } from "zod";
import type { AuthedUser } from "@/lib/auth/tokens";
import type { Db } from "@/lib/db/client";
import { dishes, restaurants } from "@/lib/db/schema";
import { dishBlock, parseAvoid, restaurantColumns, type Dish, type Restaurant } from "./catalogue";
import { distanceKm, etaMinutes } from "./eta";

const DISHES_PER_RESTAURANT = 5;
const spice = z.number().int().min(0).max(5);

export const searchFilters = z.object({
  query: z.string().trim().max(100).optional(),
  cuisine: z.string().trim().max(50).optional(),
  vegOnly: z.boolean().optional(),
  maxPrice: z.number().int().positive().optional(),
  minRating: z.number().min(0).max(5).optional(),
  maxEtaMinutes: z.number().int().positive().optional(),
  minSpice: spice.optional(),
  maxSpice: spice.optional(),
  avoidAllergens: z.array(z.string()).optional(),
  limit: z.number().int().min(1).max(20).default(10),
});

export type SearchFilters = z.input<typeof searchFilters>;

/** Lower-case words with a trailing plural "s" removed, so "biryanis" finds "Biryani". */
function words(text: string): string[] {
  const all = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return all.map((w) => (w.length > 3 ? w.replace(/s$/, "") : w));
}

function containsAll(haystack: string, needles: string[]): boolean {
  const have = new Set(words(haystack));
  return needles.every((w) => have.has(w));
}

/**
 * Restaurant names in the dataset don't describe the food ("Biryani Hub 96" sells seafood),
 * so a name only counts as a match when the query has at least two words, all in the name.
 */
function matchesQuery(query: string[], restaurant: Restaurant, dish: Dish): boolean {
  if (query.length === 0) return true;
  if (containsAll(`${dish.name} ${restaurant.cuisine}`, query)) return true;
  return query.length >= 2 && containsAll(restaurant.name, query);
}

/** Restaurants whose name shares a word with the query. A shared number counts double. */
function similarNames(query: string[], candidates: Restaurant[]): Restaurant[] {
  return candidates
    .map((restaurant) => {
      const name = new Set(words(restaurant.name));
      const score = query
        .filter((w) => name.has(w))
        .reduce((sum, w) => sum + (/^\d+$/.test(w) ? 2 : 1), 0);
      return { restaurant, score };
    })
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score || b.restaurant.rating - a.restaurant.rating)
    .slice(0, 3)
    .map((c) => c.restaurant);
}

/** Reasons a dish that matched the words was still left out, in the order they are checked. */
const EXCLUSIONS = {
  closed: "are from closed restaurants",
  diet: "don't fit the diet",
  allergens: "contain an allergen on the avoid list",
  rating: "are from restaurants rated too low",
  price: "cost too much",
  spice: "have the wrong spice level",
  eta: "would arrive too late",
} as const;
type Exclusion = keyof typeof EXCLUSIONS;

/**
 * Restaurants in the user's city with at least one dish that is safe for them and fits every
 * filter. When nothing fits, `message` says why, so an agent can explain instead of guessing.
 */
export async function searchRestaurants(db: Db, user: AuthedUser, input: SearchFilters) {
  const filters = searchFilters.parse(input);
  const avoid = parseAvoid(filters.avoidAllergens ?? []);
  const query = words(filters.query ?? "");
  const cuisine = words(filters.cuisine ?? "");

  // About 500 dishes per city, so filter here and reuse the same rules the cart enforces.
  const [cityRestaurants, cityDishes] = await Promise.all([
    db.select(restaurantColumns).from(restaurants).where(eq(restaurants.city, user.city)),
    db
      .select({ dish: dishes })
      .from(dishes)
      .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
      .where(eq(restaurants.city, user.city)),
  ]);
  const byId = new Map(cityRestaurants.map((r) => [r.id, r]));

  function exclusionFor(restaurant: Restaurant, dish: Dish, eta: number): Exclusion | null {
    if (!restaurant.isOpen) return "closed";
    const block = dishBlock(user, dish, avoid);
    if (block) return block.code === "DIET_BLOCKED" ? "diet" : "allergens";
    if (filters.vegOnly && dish.vegType !== "veg") return "diet";
    if (restaurant.rating < (filters.minRating ?? 0)) return "rating";
    if (dish.price > (filters.maxPrice ?? Infinity)) return "price";
    if (dish.spiceLevel < (filters.minSpice ?? 0)) return "spice";
    if (dish.spiceLevel > (filters.maxSpice ?? 5)) return "spice";
    if (eta > (filters.maxEtaMinutes ?? Infinity)) return "eta";
    return null;
  }

  const matches = new Map<string, (Dish & { etaMinutes: number })[]>();
  const excluded: Partial<Record<Exclusion, number>> = {};
  for (const { dish } of cityDishes) {
    const restaurant = byId.get(dish.restaurantId);
    if (!restaurant) continue;
    if (cuisine.length > 0 && !containsAll(restaurant.cuisine, cuisine)) continue;
    if (!matchesQuery(query, restaurant, dish)) continue;

    const eta = etaMinutes(dish.prepMinutes, restaurant, user);
    const reason = exclusionFor(restaurant, dish, eta);
    if (reason) {
      excluded[reason] = (excluded[reason] ?? 0) + 1;
      continue;
    }
    const list = matches.get(restaurant.id) ?? [];
    list.push({ ...dish, etaMinutes: eta });
    matches.set(restaurant.id, list);
  }

  const results = [...matches]
    .map(([id, found]) => {
      const restaurant = byId.get(id)!;
      return {
        restaurant,
        distanceKm: Math.round(distanceKm(restaurant, user) * 10) / 10,
        etaMinutes: Math.min(...found.map((d) => d.etaMinutes)),
        matchCount: found.length,
        dishes: found
          .sort((a, b) => b.rating - a.rating || a.price - b.price)
          .slice(0, DISHES_PER_RESTAURANT),
      };
    })
    .sort((a, b) => b.restaurant.rating - a.restaurant.rating || a.etaMinutes - b.etaMinutes);

  const wanted = [filters.query, filters.cuisine].filter(Boolean).join(", ") || "any dish";
  const reasons = Object.entries(excluded) as [Exclusion, number][];
  const didYouMean =
    results.length === 0 && reasons.length === 0 ? similarNames(query, cityRestaurants) : [];

  const [noun, verb] = results.length === 1 ? ["restaurant", "matches"] : ["restaurants", "match"];
  let message = `${results.length} ${noun} in ${user.city} ${verb}.`;
  if (results.length === 0 && reasons.length === 0) {
    message = `Nothing in ${user.city} matches "${wanted}".`;
  } else if (results.length === 0) {
    const why = reasons.map(([reason, n]) => `${n} ${EXCLUSIONS[reason]}`).join(", ");
    message = `No suitable match for "${wanted}" in ${user.city}. Of the dishes found, ${why}.`;
  }

  return {
    results: results.slice(0, filters.limit),
    totalRestaurants: results.length,
    message,
    didYouMean: didYouMean.map(({ id, name, cuisine, isOpen }) => ({ id, name, cuisine, isOpen })),
  };
}

export type SearchResult = Awaited<ReturnType<typeof searchRestaurants>>;
