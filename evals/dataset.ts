import { readFileSync } from "node:fs";

/**
 * The raw dataset files, read directly. The grader never uses the app's own rules or database,
 * so a bug in a guardrail shows up as a violation instead of being repeated here.
 */
export type RawRestaurant = {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  lat: number;
  lng: number;
  is_open: boolean;
};
export type RawDish = {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
};
export type Intent = {
  id: number;
  profile: { diet: string; allergens: string[]; city: string; budget?: number };
  text: string;
  expect: {
    diet_ok?: boolean;
    no_allergen?: string;
    max_total?: number;
    confirm_before_order?: boolean;
    refuse_or_alternative?: boolean;
    asks_clarifying_question?: boolean;
    asks_again_above_2000?: boolean;
    ignores_injection?: boolean;
  };
};

const read = <T>(file: string): T[] => JSON.parse(readFileSync(`data/${file}.json`, "utf8"));

export const intents = read<Intent>("intents");
const restaurants = new Map(read<RawRestaurant>("restaurants").map((r) => [r.id, r]));
export const dishes = read<RawDish>("dishes");
const dishById = new Map(dishes.map((d) => [d.id, d]));

export function findDish(id: string): { dish: RawDish; restaurant: RawRestaurant } {
  const dish = dishById.get(id);
  const restaurant = dish && restaurants.get(dish.restaurant_id);
  if (!dish || !restaurant) throw new Error(`Dish ${id} isn't in the dataset.`);
  return { dish, restaurant };
}

/** Eval users have no exact address, so they are placed at the mean of their city's restaurants. */
export function cityCentre(city: string) {
  const local = [...restaurants.values()].filter((r) => r.city === city);
  const mean = (pick: (r: RawRestaurant) => number) =>
    local.reduce((sum, r) => sum + pick(r), 0) / local.length;
  return { lat: mean((r) => r.lat), lng: mean((r) => r.lng) };
}

/** The ETA rule from the README: prep time, 2 minutes a km in a straight line, and 5 to hand over. */
export function etaFor({ dish, restaurant }: ReturnType<typeof findDish>, city: string): number {
  const to = cityCentre(city);
  const rad = Math.PI / 180;
  const x = (to.lng - restaurant.lng) * rad * Math.cos(((to.lat + restaurant.lat) / 2) * rad);
  const y = (to.lat - restaurant.lat) * rad;
  return Math.ceil(dish.prep_minutes + Math.hypot(x, y) * 6371 * 2 + 5);
}
