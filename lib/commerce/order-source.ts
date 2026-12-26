import { and, asc, eq, isNull } from "drizzle-orm";
import type { AuthedUser } from "@/lib/auth/tokens";
import type { Db } from "@/lib/db/client";
import { carts, dishes, groupItems, groupOrders, profiles, users } from "@/lib/db/schema";
import { cartBlock, loadCartForUpdate, type CartLine } from "./cart";
import {
  dishBlock,
  findRestaurant,
  restaurantBlock,
  type Block,
  type Restaurant,
} from "./catalogue";
import { CommerceError } from "./errors";

/**
 * Where an order's dishes come from: the user's own cart, or a group order they host. Checkout
 * works the same for both, so a group order can't skip the confirmation or budget rules.
 */
export type OrderSource = {
  groupId: string | null;
  /** Locks the dishes until the transaction ends. `block` is the first rule they break. */
  load: (tx: Db) => Promise<{
    restaurant: Restaurant | null;
    lines: CartLine[];
    block: Block | null;
  }>;
  /** Called in the same transaction once the order exists. */
  finish: (tx: Db, orderId: string) => Promise<unknown>;
};

export function cartSource(user: AuthedUser): OrderSource {
  return {
    groupId: null,
    load: async (tx) => {
      const cart = await loadCartForUpdate(tx, user.userId);
      return { ...cart, block: cartBlock(user, cart) };
    },
    // The allergens mentioned for this cart go with it.
    finish: (tx) => tx.delete(carts).where(eq(carts.userId, user.userId)),
  };
}

/** Everyone's choices in a group order, each with the profile it has to suit. */
export function loadGroupItems(db: Db, groupId: string) {
  return db
    .select({
      dish: dishes,
      quantity: groupItems.quantity,
      person: { id: users.id, name: users.name },
      profile: profiles,
    })
    .from(groupItems)
    .innerJoin(dishes, eq(dishes.id, groupItems.dishId))
    .innerJoin(users, eq(users.id, groupItems.userId))
    .innerJoin(profiles, eq(profiles.userId, groupItems.userId))
    .where(eq(groupItems.groupId, groupId))
    .orderBy(asc(users.name), asc(users.id), asc(dishes.id));
}

export function groupSource(host: AuthedUser, groupId: string): OrderSource {
  return {
    groupId,
    load: async (tx) => {
      const [group] = await tx
        .select()
        .from(groupOrders)
        .where(
          and(
            eq(groupOrders.id, groupId),
            eq(groupOrders.hostId, host.userId),
            isNull(groupOrders.orderId),
          ),
        )
        .for("update");
      if (!group) throw new CommerceError("NOT_FOUND", "This group order is no longer open.");
      const restaurant = await findRestaurant(tx, group.restaurantId);
      const items = await loadGroupItems(tx, groupId);

      const byDish = new Map<string, CartLine>();
      for (const { dish, quantity } of items) {
        const line = byDish.get(dish.id);
        byDish.set(dish.id, { dish, quantity: quantity + (line?.quantity ?? 0) });
      }
      const lines = [...byDish.values()].sort((a, b) => (a.dish.id < b.dish.id ? -1 : 1));
      return { restaurant, lines, block: groupBlock(host, restaurant, items) };
    },
    finish: (tx, orderId) =>
      tx.update(groupOrders).set({ orderId }).where(eq(groupOrders.id, groupId)),
  };
}

/** Each dish is checked against the person who chose it, not the host. */
function groupBlock(
  host: AuthedUser,
  restaurant: Restaurant,
  items: Awaited<ReturnType<typeof loadGroupItems>>,
): Block | null {
  if (items.length === 0) {
    return { code: "CART_EMPTY", message: "Nobody has chosen a dish yet." };
  }
  const closed = restaurantBlock(host, restaurant);
  if (closed) return closed;
  for (const { dish, person, profile } of items) {
    const block = dishBlock(profile, dish);
    // Doesn't say why, because that would tell the host about someone's allergy.
    if (block) {
      const message = `${dish.name} no longer suits ${person.name}. Ask them to choose again.`;
      return { code: block.code, message };
    }
  }
  return null;
}
