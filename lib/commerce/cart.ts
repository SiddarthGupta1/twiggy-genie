import { and, asc, eq, isNull } from "drizzle-orm";
import type { AuthedUser } from "@/lib/auth/tokens";
import type { Db } from "@/lib/db/client";
import { cartItems, carts, dishes, orderPreviews, restaurants } from "@/lib/db/schema";
import { budgetFlags } from "@/lib/guardrails/budget";
import {
  dishBlock,
  parseAvoid,
  restaurantBlock,
  restaurantColumns,
  type Block,
  type Dish,
  type Restaurant,
} from "./catalogue";
import { CommerceError } from "./errors";
import { etaMinutes } from "./eta";

export const MAX_QUANTITY = 50;

type CartLine = { dish: Dish; quantity: number };
export type LoadedCart = {
  /** Allergens mentioned while building this cart, on top of the profile. */
  avoidAllergens: string[];
  /** Taken from the dishes, which always share one restaurant. Null when the cart is empty. */
  restaurant: Restaurant | null;
  lines: CartLine[];
};

async function loadLines(db: Db, userId: string) {
  const rows = await db
    .select({ dish: dishes, quantity: cartItems.quantity, restaurant: restaurantColumns })
    .from(cartItems)
    .innerJoin(carts, eq(carts.id, cartItems.cartId))
    .innerJoin(dishes, eq(dishes.id, cartItems.dishId))
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
    .where(eq(carts.userId, userId))
    .orderBy(asc(dishes.id));
  return {
    restaurant: rows[0]?.restaurant ?? null,
    lines: rows.map(({ dish, quantity }): CartLine => ({ dish, quantity })),
  };
}

/** Creates the user's cart if needed and locks it until the transaction ends. */
export async function loadCartForUpdate(tx: Db, userId: string) {
  const [cart] = await tx
    .insert(carts)
    .values({ userId })
    .onConflictDoUpdate({ target: carts.userId, set: { updatedAt: new Date() } })
    .returning();
  return {
    cartId: cart.id,
    avoidAllergens: cart.avoidAllergens,
    ...(await loadLines(tx, userId)),
  };
}

export function cartTotal(lines: LoadedCart["lines"]): number {
  return lines.reduce((sum, { dish, quantity }) => sum + dish.price * quantity, 0);
}

/** The slowest dish sets the prep time, because the order leaves the kitchen together. */
export function cartPrepMinutes(lines: LoadedCart["lines"]): number {
  return Math.max(...lines.map(({ dish }) => dish.prepMinutes));
}

/** The first rule the cart breaks. Checked again at checkout, since profiles and menus change. */
export function cartBlock(user: AuthedUser, loaded: LoadedCart): Block | null {
  const { restaurant, lines, avoidAllergens } = loaded;
  if (!restaurant || lines.length === 0) {
    return { code: "CART_EMPTY", message: "The cart is empty. Add a dish first." };
  }
  const closed = restaurantBlock(user, restaurant);
  if (closed) return closed;
  for (const { dish } of lines) {
    const block = dishBlock(user, dish, avoidAllergens);
    if (block) return block;
  }
  return null;
}

function toView(user: AuthedUser, loaded: LoadedCart) {
  const { avoidAllergens, restaurant, lines } = loaded;
  const total = cartTotal(lines);
  const hasEta = restaurant !== null && lines.length > 0 && restaurant.city === user.city;
  return {
    restaurant: restaurant && { id: restaurant.id, name: restaurant.name },
    items: lines.map(({ dish, quantity }) => ({
      dishId: dish.id,
      name: dish.name,
      vegType: dish.vegType,
      spiceLevel: dish.spiceLevel,
      unitPrice: dish.price,
      quantity,
      lineTotal: dish.price * quantity,
    })),
    total,
    etaMinutes: hasEta ? etaMinutes(cartPrepMinutes(lines), restaurant, user) : null,
    budget: user.defaultBudget,
    ...budgetFlags(total, user.defaultBudget),
    avoidAllergens,
    /** Set when something in the cart can no longer be ordered. */
    problem: lines.length > 0 ? (cartBlock(user, loaded)?.message ?? null) : null,
  };
}

export type CartView = ReturnType<typeof toView>;

const EMPTY_CART: LoadedCart = { avoidAllergens: [], restaurant: null, lines: [] };

export async function viewCart(db: Db, user: AuthedUser): Promise<CartView> {
  const [[cart], contents] = await Promise.all([
    db.select().from(carts).where(eq(carts.userId, user.userId)),
    loadLines(db, user.userId),
  ]);
  return toView(user, { avoidAllergens: cart?.avoidAllergens ?? [], ...contents });
}

type AddInput = {
  dishId: string;
  quantity?: number;
  avoidAllergens?: readonly string[];
  /** "add" (the default) turns a line of 1 plus 2 into 3. "set" makes it exactly 2. */
  mode?: "add" | "set";
  /** Drops the other dishes, but only if this one is allowed. Keeps the avoid list. */
  replaceCart?: boolean;
};

export async function addToCart(db: Db, user: AuthedUser, input: AddInput): Promise<CartView> {
  const adding = input.quantity ?? 1;
  assertQuantity(adding);
  const newAvoid = parseAvoid(input.avoidAllergens ?? []);

  return db.transaction(async (tx) => {
    const [found] = await tx
      .select({ dish: dishes, restaurant: restaurantColumns })
      .from(dishes)
      .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
      .where(eq(dishes.id, input.dishId));
    if (!found) throw new CommerceError("NOT_FOUND", `There is no dish with id ${input.dishId}.`);
    const { dish, restaurant } = found;
    const current = await loadCartForUpdate(tx, user.userId);
    const kept = input.replaceCart ? [] : current.lines;

    // An allergen mentioned once applies to the whole cart, including what's already in it.
    const avoidAllergens = mergeAvoid(current.avoidAllergens, newAvoid);
    const block =
      restaurantBlock(user, restaurant) ??
      dishBlock(user, dish, avoidAllergens) ??
      kept
        .map((line) => dishBlock(user, line.dish, avoidAllergens))
        .find((reason) => reason !== null);
    if (block) throw new CommerceError(block.code, block.message);

    if (kept.length > 0 && current.restaurant && current.restaurant.id !== restaurant.id) {
      throw new CommerceError(
        "OTHER_RESTAURANT",
        `The cart already has dishes from ${current.restaurant.name}. Clear it before ordering from ${restaurant.name}.`,
      );
    }
    const others = kept.filter((line) => line.dish.id !== dish.id);
    const existing = kept.find((line) => line.dish.id === dish.id);
    const quantity = adding + (input.mode === "set" ? 0 : (existing?.quantity ?? 0));
    assertQuantity(quantity);

    await saveAvoid(tx, current, avoidAllergens);
    if (quantity !== existing?.quantity) await askAfresh(tx, user.userId);
    if (input.replaceCart) {
      await tx.delete(cartItems).where(eq(cartItems.cartId, current.cartId));
    }
    await tx
      .insert(cartItems)
      .values({ cartId: current.cartId, dishId: dish.id, quantity })
      .onConflictDoUpdate({ target: [cartItems.cartId, cartItems.dishId], set: { quantity } });

    const lines = [...others, { dish, quantity }].sort((a, b) => (a.dish.id < b.dish.id ? -1 : 1));
    return toView(user, { avoidAllergens, restaurant, lines });
  });
}

/**
 * Sets the exact quantity of a dish already in the cart. Zero removes it. Removing the last
 * dish keeps the avoid list, so swapping one dish for another can't forget an allergy.
 */
export async function updateCartItem(
  db: Db,
  user: AuthedUser,
  input: { dishId: string; quantity: number; avoidAllergens?: readonly string[] },
): Promise<CartView> {
  const { dishId, quantity } = input;
  if (quantity !== 0) assertQuantity(quantity);
  const newAvoid = parseAvoid(input.avoidAllergens ?? []);
  return db.transaction(async (tx) => {
    const current = await loadCartForUpdate(tx, user.userId);
    const existing = current.lines.find((line) => line.dish.id === dishId);
    if (!existing) {
      throw new CommerceError("NOT_FOUND", `Dish ${dishId} is not in the cart.`);
    }
    if (quantity !== existing.quantity) await askAfresh(tx, user.userId);
    const lines = current.lines
      .map((line) => (line.dish.id === dishId ? { ...line, quantity } : line))
      .filter((line) => line.quantity > 0);
    // Never refused: a cart that breaks a new rule reports it as `problem` and can't be ordered.
    const avoidAllergens = mergeAvoid(current.avoidAllergens, newAvoid);
    await saveAvoid(tx, current, avoidAllergens);

    const row = and(eq(cartItems.cartId, current.cartId), eq(cartItems.dishId, dishId));
    if (quantity === 0) await tx.delete(cartItems).where(row);
    else await tx.update(cartItems).set({ quantity }).where(row);
    const restaurant = lines.length > 0 ? current.restaurant : null;
    return toView(user, { avoidAllergens, restaurant, lines });
  });
}

export async function clearCart(db: Db, user: AuthedUser): Promise<CartView> {
  // The items go with the cart, and so do any allergens mentioned for it.
  await Promise.all([
    db.delete(carts).where(eq(carts.userId, user.userId)),
    askAfresh(db, user.userId),
  ]);
  return toView(user, EMPTY_CART);
}

/** Removes everything, including any allergens mentioned for this cart. */
export async function emptyCart(tx: Db, cartId: string) {
  await tx.delete(carts).where(eq(carts.id, cartId));
}

/** A changed cart is a new question: a second yes asked for earlier no longer counts. */
async function askAfresh(tx: Db, userId: string) {
  await tx
    .update(orderPreviews)
    .set({ ackRequestedAt: null })
    .where(and(eq(orderPreviews.userId, userId), isNull(orderPreviews.usedAt)));
}

function mergeAvoid(current: readonly string[], added: readonly string[]): string[] {
  return [...new Set([...current, ...added])];
}

async function saveAvoid(
  tx: Db,
  cart: { cartId: string; avoidAllergens: string[] },
  avoidAllergens: string[],
) {
  if (avoidAllergens.length === cart.avoidAllergens.length) return;
  await tx.update(carts).set({ avoidAllergens }).where(eq(carts.id, cart.cartId));
}

function assertQuantity(quantity: number) {
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new CommerceError("INVALID_INPUT", "Quantity must be a whole number of at least 1.");
  }
  if (quantity > MAX_QUANTITY) {
    throw new CommerceError("QUANTITY_LIMIT", `The limit is ${MAX_QUANTITY} of one dish.`);
  }
}
