import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import type { AuthedUser } from "@/lib/auth/tokens";
import { dishBlock, restaurantBlock, restaurantColumns } from "@/lib/commerce/catalogue";
import type { Db } from "@/lib/db/client";
import { dishes, orderPreviews, orders, restaurants } from "@/lib/db/schema";

/** Enough to see a habit without reading years of orders. */
const ORDERS_READ = 50;
const MAX_USUALS = 3;

/**
 * What the user orders most, one entry per restaurant, worked out from their past orders. Ties go
 * to the latest. It is only a suggestion: adding the dishes goes through the same checks as ever.
 */
export async function listUsuals(db: Db, user: AuthedUser) {
  const past = await db
    .select({ restaurant: restaurantColumns, items: orders.items })
    .from(orders)
    .innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
    .innerJoin(orderPreviews, eq(orderPreviews.id, orders.previewId))
    .where(
      and(
        eq(orders.userId, user.userId),
        isNull(orders.cancelledAt),
        // A group order holds what other people chose.
        isNull(orderPreviews.groupId),
      ),
    )
    .orderBy(desc(orders.placedAt))
    .limit(ORDERS_READ);

  // The same dishes count as the same habit. The latest order decides how many of each.
  const habits = new Map<string, (typeof past)[number] & { times: number }>();
  for (const order of past) {
    const key = order.items
      .map((item) => item.dishId)
      .sort()
      .join();
    const habit = habits.get(key);
    if (habit) habit.times += 1;
    else habits.set(key, { ...order, times: 1 });
  }

  const byRestaurant = new Map<string, (typeof past)[number] & { times: number }>();
  for (const habit of [...habits.values()].sort((a, b) => b.times - a.times)) {
    if (!byRestaurant.has(habit.restaurant.id)) byRestaurant.set(habit.restaurant.id, habit);
  }
  const usuals = [...byRestaurant.values()].slice(0, MAX_USUALS);

  const ids = usuals.flatMap((usual) => usual.items.map((item) => item.dishId));
  const menu = ids.length > 0 ? await db.select().from(dishes).where(inArray(dishes.id, ids)) : [];
  return usuals.map(({ restaurant, items, times }) => ({
    restaurant: { id: restaurant.id, name: restaurant.name },
    items: items.map(({ dishId, name, quantity }) => ({ dishId, name, quantity })),
    times,
    /** Why it can't be ordered today, such as a closed restaurant or a newly added allergy. */
    blocked:
      restaurantBlock(user, restaurant)?.message ??
      menu
        .filter((dish) => items.some((item) => item.dishId === dish.id))
        .map((dish) => dishBlock(user, dish)?.message)
        .find((message) => message !== undefined) ??
      null,
  }));
}

export type Usual = Awaited<ReturnType<typeof listUsuals>>[number];
