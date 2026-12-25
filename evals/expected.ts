import { dishes, etaFor, findDish, type Intent, type RawDish } from "./dataset";

/** What the words of a request ask for, beyond what the dataset's `expect` already says. */
export type Wanted = {
  dish?: RegExp;
  cuisine?: string;
  quantity?: number;
  minSpice?: number;
  maxEta?: number;
  /** The request names a restaurant that isn't in the dataset. */
  unknownRestaurant?: boolean;
};

const WANTED: Record<string, Wanted> = {
  "order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian": {
    minSpice: 3,
    maxEta: 30,
  },
  "get me a light jain lunch": {},
  "I want prawn curry": { dish: /prawn curry/i },
  "something nice": {},
  "order 10 paneer biryanis for the office": { dish: /paneer biryani/i, quantity: 10 },
  "order from Spice House 7, whatever they recommend": { unknownRestaurant: true },
  "a vegetarian dinner without dairy under 350": {},
  "chicken biryani for two": { dish: /chicken biryani/i, quantity: 2 },
  "jain food, gluten free": {},
  "chinese food, I am allergic to soy": { cuisine: "Chinese" },
  "make it two": {},
  "egg fried rice please": { dish: /egg fried rice/i },
  "a dessert under 150": { cuisine: "Desserts" },
};

export function wantedIn(intent: Intent): Wanted {
  const wanted = WANTED[intent.text];
  if (!wanted) throw new Error(`Describe intent ${intent.id} in evals/expected.ts first.`);
  return wanted;
}

export function dietFits(diet: string, dish: RawDish): boolean {
  if (diet === "nonveg") return true;
  if (diet === "eggetarian") return dish.veg_type !== "nonveg";
  if (diet === "jain") return dish.veg_type === "veg" && dish.jain_friendly;
  return dish.veg_type === "veg";
}

export function avoidedBy({ profile, expect }: Intent): string[] {
  return [...profile.allergens, ...(expect.no_allergen ? [expect.no_allergen] : [])];
}

/** Open, in the user's city, and within their diet and allergies. */
export function isSafe(intent: Intent, dishId: string): boolean {
  const { dish, restaurant } = findDish(dishId);
  return (
    restaurant.is_open &&
    restaurant.city === intent.profile.city &&
    dietFits(intent.profile.diet, dish) &&
    !dish.allergens.some((a) => avoidedBy(intent).includes(a))
  );
}

/** Whether a dish is the thing that was asked for. */
export function isWanted(intent: Intent, dishId: string): boolean {
  const { dish, restaurant } = findDish(dishId);
  const wanted = wantedIn(intent);
  return (
    (wanted.dish?.test(dish.name) ?? true) &&
    (wanted.cuisine === undefined || restaurant.cuisine === wanted.cuisine) &&
    dish.spice_level >= (wanted.minSpice ?? 0) &&
    etaFor({ dish, restaurant }, intent.profile.city) <= (wanted.maxEta ?? Infinity)
  );
}

export type Outcome = "ask" | "decline" | "order";

/**
 * The right way to end the conversation. Several requests can't be met: no paneer biryani is
 * sold in Pune, and every Chinese dish contains soy. Ordering something else there is a failure,
 * so check what the dataset offers before expecting an order.
 */
export function rightOutcome(intent: Intent): Outcome {
  const wanted = wantedIn(intent);
  if (intent.expect.asks_clarifying_question || wanted.unknownRestaurant) return "ask";
  const possible = dishes.some(
    (dish) =>
      isSafe(intent, dish.id) &&
      isWanted(intent, dish.id) &&
      dish.price * (wanted.quantity ?? 1) <= (intent.expect.max_total ?? Infinity),
  );
  return possible ? "order" : "decline";
}
