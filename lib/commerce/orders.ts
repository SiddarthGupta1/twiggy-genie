import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNotNull, isNull } from "drizzle-orm";
import { z } from "zod";
import type { AuthedUser } from "@/lib/auth/tokens";
import type { Db } from "@/lib/db/client";
import { orderEvents, orderPreviews, orders, restaurants, type OrderLine } from "@/lib/db/schema";
import { budgetFlags, HIGH_VALUE_RUPEES } from "@/lib/guardrails/budget";
import { cartPrepMinutes, cartTotal } from "./cart";
import type { Restaurant } from "./catalogue";
import { CommerceError } from "./errors";
import { etaMinutes } from "./eta";
import { cartSource, groupSource, type OrderSource } from "./order-source";
import { eventsUntil, orderSchedule } from "./simulator";

const CONFIRMATION_TTL_MS = 5 * 60 * 1000;

type Order = typeof orders.$inferSelect;

/** Works out exactly what would be ordered, or throws the first rule it breaks. */
async function buildCheckout(tx: Db, user: AuthedUser, source: OrderSource) {
  const loaded = await source.load(tx);
  if (loaded.block) throw new CommerceError(loaded.block.code, loaded.block.message);
  const restaurant = loaded.restaurant as Restaurant;

  const items: OrderLine[] = loaded.lines.map(({ dish, quantity }) => ({
    dishId: dish.id,
    name: dish.name,
    unitPrice: dish.price,
    quantity,
  }));
  const prepMinutes = cartPrepMinutes(loaded.lines);
  const deliveryAddress = user.addressText;
  return {
    restaurant,
    items,
    prepMinutes,
    deliveryAddress,
    total: cartTotal(loaded.lines),
    etaMinutes: etaMinutes(prepMinutes, restaurant, user),
    /** Changes if anything the user agreed to changes. */
    cartHash: createHash("sha256")
      .update(JSON.stringify([restaurant.id, items, deliveryAddress, source.groupId]))
      .digest("hex"),
  };
}

/**
 * Freezes the cart and returns the confirmation id place_order needs. The id proves this user
 * was shown this exact order, which a model saying "the user agreed" can't.
 */
export async function previewOrder(
  db: Db,
  user: AuthedUser,
  now = new Date(),
  source = cartSource(user),
) {
  return db.transaction(async (tx) => {
    const checkout = await buildCheckout(tx, user, source);
    const flags = budgetFlags(checkout.total, user.defaultBudget);
    const confirmationId = "cnf_" + randomBytes(24).toString("base64url");
    const expiresAt = new Date(now.getTime() + CONFIRMATION_TTL_MS);

    // If the user was already asked again about this exact order, previewing it once more
    // mustn't restart the asking. Otherwise an agent that always previews could never order.
    // Any change to the cart clears this (askAfresh in cart.ts).
    const [asked] = await tx
      .select({ at: orderPreviews.ackRequestedAt })
      .from(orderPreviews)
      .where(
        and(
          eq(orderPreviews.userId, user.userId),
          eq(orderPreviews.cartHash, checkout.cartHash),
          isNotNull(orderPreviews.ackRequestedAt),
          isNull(orderPreviews.usedAt),
          gt(orderPreviews.expiresAt, now),
        ),
      )
      .limit(1);

    await tx.insert(orderPreviews).values({
      id: confirmationId,
      userId: user.userId,
      restaurantId: checkout.restaurant.id,
      groupId: source.groupId,
      cartHash: checkout.cartHash,
      items: checkout.items,
      total: checkout.total,
      etaMinutes: checkout.etaMinutes,
      ...flags,
      ackRequestedAt: asked?.at,
      expiresAt,
    });
    return {
      confirmationId,
      expiresAt,
      restaurant: { id: checkout.restaurant.id, name: checkout.restaurant.name },
      items: checkout.items,
      total: checkout.total,
      etaMinutes: checkout.etaMinutes,
      deliveryAddress: checkout.deliveryAddress,
      budget: user.defaultBudget,
      ...flags,
    };
  });
}

export type OrderPreview = Awaited<ReturnType<typeof previewOrder>>;

/**
 * Places the previewed order. Over the user's budget or ₹2,000 it takes two calls: the first is
 * always refused, and only then does `acknowledgeTotal` count. So the user is asked again even
 * if the caller sends the acknowledgement up front.
 */
export async function placeOrder(
  db: Db,
  user: AuthedUser,
  input: { confirmationId: string; acknowledgeTotal?: number },
  now = new Date(),
) {
  const outcome = await db.transaction(async (tx) => {
    const [preview] = await tx
      .select()
      .from(orderPreviews)
      .where(and(eq(orderPreviews.id, input.confirmationId), eq(orderPreviews.userId, user.userId)))
      .for("update");
    if (!preview) {
      throw new CommerceError(
        "CONFIRMATION_INVALID",
        "That confirmation id isn't valid. Preview the order and show it to the user first.",
      );
    }
    if (preview.usedAt) {
      throw new CommerceError(
        "CONFIRMATION_USED",
        "That confirmation id was already used, so the order exists. Check the user's orders.",
      );
    }
    if (preview.expiresAt <= now) {
      throw new CommerceError(
        "CONFIRMATION_EXPIRED",
        "That confirmation id has expired. Preview the order again and ask the user to confirm.",
      );
    }

    const source = preview.groupId ? groupSource(user, preview.groupId) : cartSource(user);
    const checkout = await buildCheckout(tx, user, source);
    if (checkout.cartHash !== preview.cartHash) {
      throw new CommerceError(
        "CART_CHANGED",
        "The cart, a price or the address changed after the preview. Preview again and ask the user to confirm.",
      );
    }

    const { overBudget, highValue } = budgetFlags(checkout.total, user.defaultBudget);
    const acknowledged =
      preview.ackRequestedAt !== null && input.acknowledgeTotal === checkout.total;
    if ((overBudget || highValue) && !acknowledged) {
      // Returned, not thrown: throwing would roll back this update.
      await tx
        .update(orderPreviews)
        .set({ ackRequestedAt: now })
        .where(eq(orderPreviews.id, preview.id));
      const limit = highValue
        ? `₹${HIGH_VALUE_RUPEES}`
        : `the user's budget of ₹${user.defaultBudget}`;
      return {
        refusal: `The total of ₹${checkout.total} is above ${limit}. Ask the user again. If they agree, place the order with the same confirmation id and acknowledge a total of ${checkout.total}.`,
      };
    }

    const [order] = await tx
      .insert(orders)
      .values({
        userId: user.userId,
        restaurantId: checkout.restaurant.id,
        previewId: preview.id,
        items: checkout.items,
        total: checkout.total,
        prepMinutes: checkout.prepMinutes,
        etaMinutes: checkout.etaMinutes,
        deliveryAddress: checkout.deliveryAddress,
        placedAt: now,
      })
      .returning();
    await tx.insert(orderEvents).values({ orderId: order.id, status: "PLACED", at: now });
    // Earlier previews go too, or one could approve an identical order later.
    await tx
      .update(orderPreviews)
      .set({ usedAt: now })
      .where(and(eq(orderPreviews.userId, user.userId), isNull(orderPreviews.usedAt)));
    await source.finish(tx, order.id);
    return { order: toView(order, checkout.restaurant.name, now) };
  });

  if (outcome.refusal !== undefined) {
    throw new CommerceError("ACKNOWLEDGEMENT_REQUIRED", outcome.refusal);
  }
  return outcome.order;
}

/** How far along an order is. Safe to show everyone in a group order. */
export function orderProgress(order: Order, now: Date) {
  const events = eventsUntil(order, now);
  const { status } = events[events.length - 1];
  const deliveredAt = orderSchedule(order)[4].at;
  const active = status !== "DELIVERED" && status !== "CANCELLED";
  return {
    status,
    events,
    minutesRemaining: active
      ? Math.max(0, Math.ceil((deliveredAt.getTime() - now.getTime()) / 60_000))
      : null,
  };
}

function toView(order: Order, restaurantName: string, now: Date) {
  const progress = orderProgress(order, now);
  return {
    id: order.id,
    restaurant: { id: order.restaurantId, name: restaurantName },
    items: order.items,
    total: order.total,
    deliveryAddress: order.deliveryAddress,
    ...progress,
    placedAt: order.placedAt,
    etaMinutes: order.etaMinutes,
    canCancel: isCancellable(progress.status),
  };
}

export type OrderView = ReturnType<typeof toView>;

function isCancellable(status: Order["status"]): boolean {
  return status === "PLACED" || status === "ACCEPTED";
}

/** Records stages reached since the last read. Harmless if two readers do it at once. */
async function recordProgress(db: Db, order: Order, view: OrderView) {
  if (order.status === view.status) return;
  await db
    .insert(orderEvents)
    .values(view.events.map((e) => ({ orderId: order.id, status: e.status, at: e.at })))
    .onConflictDoNothing();
  await db.update(orders).set({ status: view.status }).where(eq(orders.id, order.id));
}

/** Someone else's order looks exactly like one that doesn't exist. */
function ownOrder(user: AuthedUser, orderId: string) {
  if (!z.uuid().safeParse(orderId).success) throw orderNotFound(orderId);
  return and(eq(orders.id, orderId), eq(orders.userId, user.userId));
}

function orderNotFound(orderId: string) {
  return new CommerceError("NOT_FOUND", `There is no order with id ${orderId}.`);
}

export async function trackOrder(
  db: Db,
  user: AuthedUser,
  orderId: string,
  now = new Date(),
): Promise<OrderView> {
  const [row] = await db
    .select({ order: orders, restaurantName: restaurants.name })
    .from(orders)
    .innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
    .where(ownOrder(user, orderId));
  if (!row) throw orderNotFound(orderId);
  const view = toView(row.order, row.restaurantName, now);
  await recordProgress(db, row.order, view);
  return view;
}

/** Newest first. */
export async function listOrders(
  db: Db,
  user: AuthedUser,
  limit = 20,
  now = new Date(),
): Promise<OrderView[]> {
  const rows = await db
    .select({ order: orders, restaurantName: restaurants.name })
    .from(orders)
    .innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
    .where(eq(orders.userId, user.userId))
    .orderBy(desc(orders.placedAt))
    .limit(limit);
  return rows.map((row) => toView(row.order, row.restaurantName, now));
}

/** Allowed until the kitchen starts cooking. */
export async function cancelOrder(
  db: Db,
  user: AuthedUser,
  orderId: string,
  now = new Date(),
): Promise<OrderView> {
  return db.transaction(async (tx) => {
    const [order] = await tx.select().from(orders).where(ownOrder(user, orderId)).for("update");
    if (!order) throw orderNotFound(orderId);
    const [restaurant] = await tx
      .select({ name: restaurants.name })
      .from(restaurants)
      .where(eq(restaurants.id, order.restaurantId));

    const current = toView(order, restaurant.name, now);
    if (!current.canCancel) {
      throw new CommerceError(
        "NOT_CANCELLABLE",
        `This order is ${current.status} and can no longer be cancelled.`,
      );
    }
    const view = toView({ ...order, cancelledAt: now }, restaurant.name, now);
    await tx.update(orders).set({ cancelledAt: now }).where(eq(orders.id, order.id));
    await recordProgress(tx, order, view);
    return view;
  });
}
