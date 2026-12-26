import { randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import type { AuthedUser } from "@/lib/auth/tokens";
import type { Db } from "@/lib/db/client";
import { dishes, groupItems, groupOrders, orderPreviews, orders, users } from "@/lib/db/schema";
import { MAX_QUANTITY } from "./cart";
import { dishBlock, findRestaurant, restaurantBlock } from "./catalogue";
import { CommerceError } from "./errors";
import { groupSource, loadGroupItems } from "./order-source";
import { orderProgress, previewOrder } from "./orders";

type Group = typeof groupOrders.$inferSelect;

async function findGroup(db: Db, code: string): Promise<Group> {
  const [group] = await db.select().from(groupOrders).where(eq(groupOrders.code, code));
  if (!group) throw new CommerceError("NOT_FOUND", "This group order link doesn't work.");
  return group;
}

/** Starts a group order that others can join by link, or returns the one already open here. */
export async function startGroup(db: Db, host: AuthedUser, restaurantId: string) {
  const block = restaurantBlock(host, await findRestaurant(db, restaurantId));
  if (block) throw new CommerceError(block.code, block.message);
  const [open] = await db
    .select({ code: groupOrders.code })
    .from(groupOrders)
    .where(
      and(
        eq(groupOrders.hostId, host.userId),
        eq(groupOrders.restaurantId, restaurantId),
        isNull(groupOrders.orderId),
      ),
    );
  if (open) return open;
  // Long enough that a link can't be guessed.
  const code = randomBytes(9).toString("base64url");
  await db.insert(groupOrders).values({ code, hostId: host.userId, restaurantId });
  return { code };
}

/** What everyone with the link sees. Only the host learns the order's id and address. */
export async function getGroup(db: Db, user: AuthedUser, code: string, now = new Date()) {
  const group = await findGroup(db, code);
  const [restaurant, [host], items, [order]] = await Promise.all([
    findRestaurant(db, group.restaurantId),
    db.select({ name: users.name }).from(users).where(eq(users.id, group.hostId)),
    loadGroupItems(db, group.id),
    group.orderId ? db.select().from(orders).where(eq(orders.id, group.orderId)) : [],
  ]);

  const people = new Map<string, { name: string; isYou: boolean; items: GroupLine[] }>();
  for (const { dish, quantity, person } of items) {
    const entry = people.get(person.id) ?? {
      name: person.name,
      isYou: person.id === user.userId,
      items: [],
    };
    const { id: dishId, name, price } = dish;
    entry.items.push({ dishId, name, quantity, lineTotal: price * quantity });
    people.set(person.id, entry);
  }
  const isHost = group.hostId === user.userId;
  return {
    code: group.code,
    restaurant: { id: restaurant.id, name: restaurant.name },
    hostName: host.name,
    isHost,
    people: [...people.values()],
    total: items.reduce((sum, { dish, quantity }) => sum + dish.price * quantity, 0),
    /** Set once the host has placed the order. */
    order: order ? { ...orderProgress(order, now), id: isHost ? order.id : null } : null,
  };
}

type GroupLine = { dishId: string; name: string; quantity: number; lineTotal: number };
export type GroupView = Awaited<ReturnType<typeof getGroup>>;

/** Sets how many of a dish this person wants. Zero removes it. Their own diet rules apply. */
export async function setGroupItem(
  db: Db,
  user: AuthedUser,
  code: string,
  { dishId, quantity }: { dishId: string; quantity: number },
): Promise<GroupView> {
  if (!Number.isInteger(quantity) || quantity < 0) {
    throw new CommerceError("INVALID_INPUT", "Quantity must be a whole number.");
  }
  if (quantity > MAX_QUANTITY) {
    throw new CommerceError("QUANTITY_LIMIT", `The limit is ${MAX_QUANTITY} of one dish.`);
  }
  await db.transaction(async (tx) => {
    // The lock makes this wait if the host is placing the order right now.
    const [group] = await tx
      .select()
      .from(groupOrders)
      .where(eq(groupOrders.code, code))
      .for("update");
    if (!group) throw new CommerceError("NOT_FOUND", "This group order link doesn't work.");
    if (group.orderId) {
      throw new CommerceError("GROUP_CLOSED", "The host has already placed this order.");
    }
    if (quantity === 0) {
      await tx
        .delete(groupItems)
        .where(
          and(
            eq(groupItems.groupId, group.id),
            eq(groupItems.userId, user.userId),
            eq(groupItems.dishId, dishId),
          ),
        );
    } else {
      const [dish] = await tx
        .select()
        .from(dishes)
        .where(and(eq(dishes.id, dishId), eq(dishes.restaurantId, group.restaurantId)));
      if (!dish) {
        throw new CommerceError("NOT_FOUND", "That dish isn't on this restaurant's menu.");
      }
      const block = dishBlock(user, dish);
      if (block) throw new CommerceError(block.code, block.message);
      await tx
        .insert(groupItems)
        .values({ groupId: group.id, userId: user.userId, dishId, quantity })
        .onConflictDoUpdate({
          target: [groupItems.groupId, groupItems.userId, groupItems.dishId],
          set: { quantity },
        });
    }
    // The order changed, so a second yes the host gave earlier no longer counts.
    await tx
      .update(orderPreviews)
      .set({ ackRequestedAt: null })
      .where(and(eq(orderPreviews.groupId, group.id), isNull(orderPreviews.usedAt)));
  });
  return getGroup(db, user, code);
}

/** Freezes the group's order for the host, who then places it like any other. */
export async function previewGroupOrder(db: Db, host: AuthedUser, code: string, now = new Date()) {
  const group = await findGroup(db, code);
  if (group.hostId !== host.userId) {
    throw new CommerceError("NOT_HOST", "Only the person who started this can place the order.");
  }
  return previewOrder(db, host, now, groupSource(host, group.id));
}
