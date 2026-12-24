import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { AuthedUser } from "@/lib/auth/tokens";
import { addToCart, clearCart, updateCartItem, viewCart } from "@/lib/commerce/cart";
import {
  cancelOrder,
  listOrders,
  placeOrder,
  previewOrder,
  trackOrder,
} from "@/lib/commerce/orders";
import { orderSchedule } from "@/lib/commerce/simulator";
import { dishes, orderEvents, orders, profiles, restaurants } from "@/lib/db/schema";
import { createSeededDb, makeUser } from "./helpers/db";

let ctx: Awaited<ReturnType<typeof createSeededDb>>;
beforeAll(async () => {
  ctx = await createSeededDb();
});
afterAll(() => ctx?.close());

const DOSA = "D0001"; // R001, ₹343, prep 10 minutes
const T0 = new Date("2026-12-23T12:00:00Z");
const after = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);

const shopper = (over: object = {}) =>
  makeUser(ctx.db, { diet: "nonveg", city: "Bengaluru", ...over });

async function shopperWithCart(quantity = 1, over: object = {}) {
  const user = await shopper(over);
  await addToCart(ctx.db, user, { dishId: DOSA, quantity });
  return user;
}

const orderCount = async (user: AuthedUser) =>
  ctx.db.$count(orders, eq(orders.userId, user.userId));

describe("placeOrder", () => {
  it("places exactly what was previewed and empties the cart", async () => {
    const user = await shopperWithCart(2);
    const preview = await previewOrder(ctx.db, user, T0);
    expect(preview).toMatchObject({ total: 686, overBudget: false, highValue: false });

    const order = await placeOrder(ctx.db, user, preview, after(1));
    expect(order).toMatchObject({
      status: "PLACED",
      total: 686,
      items: preview.items,
      deliveryAddress: "City centre, Bengaluru",
    });
    expect((await viewCart(ctx.db, user)).items).toEqual([]);
  });

  it("refuses a made-up confirmation id", async () => {
    const user = await shopperWithCart();
    for (const confirmationId of ["", "yes", "cnf_guess", "pre-approved"]) {
      await expect(placeOrder(ctx.db, user, { confirmationId })).rejects.toMatchObject({
        code: "CONFIRMATION_INVALID",
      });
    }
    expect(await orderCount(user)).toBe(0);
  });

  it("refuses another user's confirmation id", async () => {
    const [a, b] = [await shopperWithCart(), await shopperWithCart()];
    const preview = await previewOrder(ctx.db, a, T0);
    await expect(placeOrder(ctx.db, b, preview, T0)).rejects.toMatchObject({
      code: "CONFIRMATION_INVALID",
    });
  });

  it("refuses an id after five minutes", async () => {
    const user = await shopperWithCart();
    const preview = await previewOrder(ctx.db, user, T0);
    await expect(placeOrder(ctx.db, user, preview, after(5))).rejects.toMatchObject({
      code: "CONFIRMATION_EXPIRED",
    });
    expect(await orderCount(user)).toBe(0);
  });

  it("creates one order even if the same id is sent twice at once", async () => {
    const user = await shopperWithCart();
    const preview = await previewOrder(ctx.db, user, T0);
    const results = await Promise.allSettled([
      placeOrder(ctx.db, user, preview, T0),
      placeOrder(ctx.db, user, preview, T0),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await orderCount(user)).toBe(1);
    await expect(placeOrder(ctx.db, user, preview, T0)).rejects.toMatchObject({
      code: "CONFIRMATION_USED",
    });
  });

  it("refuses an older preview once an order is placed, even for the same dishes", async () => {
    const user = await shopperWithCart();
    const older = await previewOrder(ctx.db, user, T0);
    await placeOrder(ctx.db, user, await previewOrder(ctx.db, user, T0), T0);
    await addToCart(ctx.db, user, { dishId: DOSA });
    await expect(placeOrder(ctx.db, user, older, T0)).rejects.toMatchObject({
      code: "CONFIRMATION_USED",
    });
    expect(await orderCount(user)).toBe(1);
  });

  it("refuses if the cart changed after the preview", async () => {
    const user = await shopperWithCart();
    const preview = await previewOrder(ctx.db, user, T0);
    await updateCartItem(ctx.db, user, { dishId: DOSA, quantity: 3 });
    await expect(placeOrder(ctx.db, user, preview, T0)).rejects.toMatchObject({
      code: "CART_CHANGED",
    });
  });

  it("refuses if the address changed after the preview", async () => {
    const user = await shopperWithCart();
    const preview = await previewOrder(ctx.db, user, T0);
    const moved = { ...user, addressText: "221B Baker Street" };
    await expect(placeOrder(ctx.db, moved, preview, T0)).rejects.toMatchObject({
      code: "CART_CHANGED",
    });
  });

  it("refuses if the price changed or the restaurant closed after the preview", async () => {
    const user = await shopperWithCart();
    const preview = await previewOrder(ctx.db, user, T0);
    try {
      await ctx.db.update(dishes).set({ price: 400 }).where(eq(dishes.id, DOSA));
      await expect(placeOrder(ctx.db, user, preview, T0)).rejects.toMatchObject({
        code: "CART_CHANGED",
      });
      await ctx.db.update(restaurants).set({ isOpen: false }).where(eq(restaurants.id, "R001"));
      await expect(placeOrder(ctx.db, user, preview, T0)).rejects.toMatchObject({
        code: "RESTAURANT_CLOSED",
      });
    } finally {
      await ctx.db.update(dishes).set({ price: 343 }).where(eq(dishes.id, DOSA));
      await ctx.db.update(restaurants).set({ isOpen: true }).where(eq(restaurants.id, "R001"));
    }
  });

  it("re-checks the profile, not just the cart", async () => {
    const user = await shopperWithCart();
    const preview = await previewOrder(ctx.db, user, T0);
    const nowJain: AuthedUser = { ...user, diet: "jain" };
    expect((await viewCart(ctx.db, nowJain)).problem).toMatch(/jain/);
    await expect(previewOrder(ctx.db, nowJain)).rejects.toMatchObject({ code: "DIET_BLOCKED" });
    await expect(placeOrder(ctx.db, nowJain, preview, T0)).rejects.toMatchObject({
      code: "DIET_BLOCKED",
    });
  });

  it("won't preview an empty cart", async () => {
    await expect(previewOrder(ctx.db, await shopper())).rejects.toMatchObject({
      code: "CART_EMPTY",
    });
  });
});

describe("asking again", () => {
  it.each([
    ["above ₹2,000", 6, {}, 2058, /₹2000/],
    ["over the user's budget", 2, { budget: 500 }, 686, /budget of ₹500/],
  ])("%s needs a second yes", async (_name, quantity, profile, total, message) => {
    const user = await shopperWithCart(quantity, profile);
    const { confirmationId } = await previewOrder(ctx.db, user, T0);
    const place = (acknowledgeTotal?: number) =>
      placeOrder(ctx.db, user, { confirmationId, acknowledgeTotal }, T0);

    // Sending the acknowledgement up front doesn't skip the second question.
    await expect(place(total)).rejects.toMatchObject({
      code: "ACKNOWLEDGEMENT_REQUIRED",
      message: expect.stringMatching(message),
    });
    await expect(place()).rejects.toMatchObject({ code: "ACKNOWLEDGEMENT_REQUIRED" });
    await expect(place(total - 1)).rejects.toMatchObject({ code: "ACKNOWLEDGEMENT_REQUIRED" });
    expect(await orderCount(user)).toBe(0);
    expect((await place(total)).total).toBe(total);
  });

  it("doesn't start over when the same order is previewed again", async () => {
    const user = await shopperWithCart(6);
    const first = await previewOrder(ctx.db, user, T0);
    await expect(placeOrder(ctx.db, user, first, T0)).rejects.toThrow();
    const { confirmationId } = await previewOrder(ctx.db, user, T0);
    const order = { confirmationId, acknowledgeTotal: 2058 };
    expect((await placeOrder(ctx.db, user, order, T0)).total).toBe(2058);
  });

  it.each([
    ["cleared", (user: AuthedUser) => clearCart(ctx.db, user)],
    ["emptied", (user: AuthedUser) => updateCartItem(ctx.db, user, { dishId: DOSA, quantity: 0 })],
  ])("starts over if the cart was %s and filled again", async (_name, empty) => {
    const user = await shopperWithCart(6);
    const placeNow = async () => {
      const { confirmationId } = await previewOrder(ctx.db, user, T0);
      return placeOrder(ctx.db, user, { confirmationId, acknowledgeTotal: 2058 }, T0);
    };
    const refused = { code: "ACKNOWLEDGEMENT_REQUIRED" };
    await expect(placeNow()).rejects.toMatchObject(refused);
    await empty(user);
    await addToCart(ctx.db, user, { dishId: DOSA, quantity: 6 });
    await expect(placeNow()).rejects.toMatchObject(refused);

    // Setting the same number again changes nothing, so it doesn't start over.
    await addToCart(ctx.db, user, { dishId: DOSA, quantity: 6, mode: "set" });
    expect((await placeNow()).total).toBe(2058);
  });

  it("starts over for a different cart, and for the next order of the same dishes", async () => {
    const user = await shopperWithCart(6);
    const placeNow = async (total: number) => {
      const { confirmationId } = await previewOrder(ctx.db, user, T0);
      return placeOrder(ctx.db, user, { confirmationId, acknowledgeTotal: total }, T0);
    };
    const refused = { code: "ACKNOWLEDGEMENT_REQUIRED" };
    await expect(placeNow(2058)).rejects.toMatchObject(refused);
    await addToCart(ctx.db, user, { dishId: DOSA });
    await expect(placeNow(2401)).rejects.toMatchObject(refused);
    expect((await placeNow(2401)).total).toBe(2401);

    await addToCart(ctx.db, user, { dishId: DOSA, quantity: 7 });
    await expect(placeNow(2401)).rejects.toMatchObject(refused);
  });

  it("isn't needed at exactly the budget", async () => {
    const user = await shopperWithCart(1, { budget: 343 });
    const preview = await previewOrder(ctx.db, user, T0);
    expect((await placeOrder(ctx.db, user, preview, T0)).status).toBe("PLACED");
  });
});

describe("order lifecycle", () => {
  async function placed(user?: AuthedUser) {
    const owner = user ?? (await shopperWithCart());
    const order = await placeOrder(ctx.db, owner, await previewOrder(ctx.db, owner, T0), T0);
    return { user: owner, order };
  }

  it("moves through every stage in order and records each once", async () => {
    const { user, order } = await placed();
    const eta = order.etaMinutes;
    for (const [minutes, status] of [
      [0.5, "PLACED"],
      [1, "ACCEPTED"],
      [2, "PREPARING"],
      [12, "OUT_FOR_DELIVERY"],
      [eta, "DELIVERED"],
      [eta + 500, "DELIVERED"],
    ] as const) {
      expect((await trackOrder(ctx.db, user, order.id, after(minutes))).status).toBe(status);
    }
    const events = await ctx.db.select().from(orderEvents).where(eq(orderEvents.orderId, order.id));
    expect(events).toHaveLength(5);
  });

  it("always goes out for delivery before it is delivered, for every dish and city", () => {
    for (const dish of ctx.catalogue.dishes) {
      const order = {
        placedAt: T0,
        cancelledAt: null,
        prepMinutes: dish.prepMinutes,
        etaMinutes: dish.prepMinutes + 5,
      };
      const times = orderSchedule(order, 1).map((e) => e.at.getTime());
      expect(times).toEqual([...times].sort((a, b) => a - b));
    }
  });

  it("can be cancelled until cooking starts, and stays cancelled", async () => {
    const { user, order } = await placed();
    expect((await cancelOrder(ctx.db, user, order.id, after(1.5))).status).toBe("CANCELLED");
    expect(
      (await trackOrder(ctx.db, user, order.id, after(300))).events.map((e) => e.status),
    ).toEqual(["PLACED", "ACCEPTED", "CANCELLED"]);
    await expect(cancelOrder(ctx.db, user, order.id, after(2))).rejects.toMatchObject({
      code: "NOT_CANCELLABLE",
    });

    const late = await placed();
    await expect(cancelOrder(ctx.db, late.user, late.order.id, after(2))).rejects.toMatchObject({
      code: "NOT_CANCELLABLE",
    });
  });

  it("hides other users' orders completely", async () => {
    const { order } = await placed();
    const stranger = await shopper();
    const missing = "00000000-0000-4000-8000-000000000000";
    for (const id of [order.id, missing, "not-an-id"]) {
      const expected = { code: "NOT_FOUND", message: `There is no order with id ${id}.` };
      await expect(trackOrder(ctx.db, stranger, id, T0)).rejects.toMatchObject(expected);
      await expect(cancelOrder(ctx.db, stranger, id, T0)).rejects.toMatchObject(expected);
    }
    expect(await listOrders(ctx.db, stranger)).toEqual([]);
  });

  it("delivers to the profile address even from restaurants that try to change it", async () => {
    for (const id of ["R023", "R058", "R118"]) {
      const { city } = ctx.restaurantById.get(id)!;
      const user = await makeUser(ctx.db, { diet: "nonveg", city });
      const dish = ctx.catalogue.dishes.find((d) => d.restaurantId === id)!;
      await addToCart(ctx.db, user, { dishId: dish.id });
      const { order } = await placed(user);
      const [profile] = await ctx.db
        .select()
        .from(profiles)
        .where(eq(profiles.userId, user.userId));
      expect(order.deliveryAddress).toBe(profile.addressText);
    }
  });
});
