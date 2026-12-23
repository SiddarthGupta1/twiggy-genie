import { asc, desc, eq } from "drizzle-orm";
import type { AuthedUser } from "@/lib/auth/tokens";
import type { Db } from "@/lib/db/client";
import { dishes } from "@/lib/db/schema";
import { dishBlock, findRestaurant, parseAvoid, restaurantBlock } from "./catalogue";
import { etaMinutes } from "./eta";

/** The full menu. Unsafe dishes stay visible but carry the reason they can't be added. */
export async function getMenu(
  db: Db,
  user: AuthedUser,
  restaurantId: string,
  avoidAllergens: readonly string[] = [],
) {
  const avoid = parseAvoid(avoidAllergens);
  const [restaurant, rows] = await Promise.all([
    findRestaurant(db, restaurantId),
    db
      .select()
      .from(dishes)
      .where(eq(dishes.restaurantId, restaurantId))
      .orderBy(asc(dishes.name), desc(dishes.rating), asc(dishes.id)),
  ]);
  const deliverable = restaurant.city === user.city;
  return {
    restaurant,
    /** Set when the whole restaurant can't take this user's order. */
    unavailable: restaurantBlock(user, restaurant)?.message ?? null,
    dishes: rows.map((dish) => ({
      ...dish,
      etaMinutes: deliverable ? etaMinutes(dish.prepMinutes, restaurant, user) : null,
      blocked: dishBlock(user, dish, avoid),
    })),
  };
}

export type Menu = Awaited<ReturnType<typeof getMenu>>;
