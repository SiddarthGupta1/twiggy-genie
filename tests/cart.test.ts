import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addToCart, clearCart, updateCartItem, viewCart } from "@/lib/commerce/cart";
import { createSeededDb, makeUser } from "./helpers/db";

let ctx: Awaited<ReturnType<typeof createSeededDb>>;
beforeAll(async () => {
  ctx = await createSeededDb();
});
afterAll(() => ctx?.close());

/** R001 is an open South Indian restaurant in Bengaluru. */
const DOSA = "D0001"; // veg, not Jain, no allergens, ₹343
const CHICKEN = "D0002"; // nonveg, ₹286
const UPMA = "D0003"; // veg, Jain, gluten and tree_nut, ₹343

const bengaluru = (over: object = {}) =>
  makeUser(ctx.db, { diet: "nonveg", city: "Bengaluru", ...over });

describe("addToCart", () => {
  it("adds one by default and accumulates", async () => {
    const user = await bengaluru();
    await addToCart(ctx.db, user, { dishId: DOSA });
    const cart = await addToCart(ctx.db, user, { dishId: DOSA, quantity: 2 });
    expect(cart).toMatchObject({
      restaurant: { id: "R001" },
      items: [{ dishId: DOSA, quantity: 3, unitPrice: 343, lineTotal: 1029 }],
      total: 1029,
      problem: null,
    });
    expect(cart.etaMinutes).toBeGreaterThan(10);
    expect(await viewCart(ctx.db, user)).toEqual(cart);
  });

  it.each([
    ["a veg user from chicken", { diet: "veg" }, CHICKEN, "DIET_BLOCKED"],
    ["an eggetarian from chicken", { diet: "eggetarian" }, CHICKEN, "DIET_BLOCKED"],
    ["a Jain user from a non-Jain veg dish", { diet: "jain" }, DOSA, "DIET_BLOCKED"],
    ["a gluten allergy from upma", { allergens: ["gluten"] }, UPMA, "ALLERGEN_BLOCKED"],
    ["an unknown dish", {}, "D9999", "NOT_FOUND"],
    ["a restaurant in another city", { city: "Mumbai" }, DOSA, "NOT_DELIVERABLE"],
  ])("protects %s", async (_name, profile, dishId, code) => {
    const user = await bengaluru(profile);
    await expect(addToCart(ctx.db, user, { dishId })).rejects.toMatchObject({ code });
    expect((await viewCart(ctx.db, user)).items).toEqual([]);
  });

  it("refuses every closed restaurant", async () => {
    const closed = ctx.catalogue.restaurants.filter((r) => !r.isOpen);
    expect(closed).toHaveLength(9);
    for (const { id, city } of closed) {
      const user = await makeUser(ctx.db, { diet: "nonveg", city });
      const dish = ctx.catalogue.dishes.find((d) => d.restaurantId === id)!;
      await expect(addToCart(ctx.db, user, { dishId: dish.id })).rejects.toMatchObject({
        code: "RESTAURANT_CLOSED",
      });
    }
  });

  it("refuses to mix restaurants until the cart is cleared", async () => {
    const user = await bengaluru();
    await addToCart(ctx.db, user, { dishId: DOSA });
    const other = ctx.catalogue.dishes.find((d) => d.restaurantId === "R007")!;
    await expect(addToCart(ctx.db, user, { dishId: other.id })).rejects.toMatchObject({
      code: "OTHER_RESTAURANT",
    });
    await clearCart(ctx.db, user);
    expect((await addToCart(ctx.db, user, { dishId: other.id })).restaurant?.id).toBe("R007");
  });

  it.each([0, -1, 1.5, NaN])("refuses a quantity of %s", async (quantity) => {
    const user = await bengaluru();
    await addToCart(ctx.db, user, { dishId: DOSA, quantity: 3 });
    await expect(addToCart(ctx.db, user, { dishId: DOSA, quantity })).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
    expect((await viewCart(ctx.db, user)).items[0].quantity).toBe(3);
  });

  it("caps one dish at 50, counting what is already there", async () => {
    const user = await bengaluru();
    await addToCart(ctx.db, user, { dishId: DOSA, quantity: 49 });
    await expect(addToCart(ctx.db, user, { dishId: DOSA, quantity: 2 })).rejects.toMatchObject({
      code: "QUANTITY_LIMIT",
    });
  });
});

describe("allergens mentioned in the request", () => {
  it("block the dish, then keep applying to later adds", async () => {
    const user = await bengaluru();
    await addToCart(ctx.db, user, { dishId: DOSA, avoidAllergens: ["nuts"] });
    await expect(addToCart(ctx.db, user, { dishId: UPMA })).rejects.toMatchObject({
      code: "ALLERGEN_BLOCKED",
    });
  });

  it("are checked against dishes already in the cart", async () => {
    const user = await bengaluru();
    await addToCart(ctx.db, user, { dishId: UPMA });
    await expect(
      addToCart(ctx.db, user, { dishId: DOSA, avoidAllergens: ["wheat"] }),
    ).rejects.toMatchObject({ code: "ALLERGEN_BLOCKED" });
  });

  it("can't remove an allergen in the profile, and end with the cart", async () => {
    const user = await bengaluru({ allergens: ["gluten"] });
    await expect(
      addToCart(ctx.db, user, { dishId: UPMA, avoidAllergens: [] }),
    ).rejects.toMatchObject({ code: "ALLERGEN_BLOCKED" });

    const relaxed = await bengaluru();
    await addToCart(ctx.db, relaxed, { dishId: DOSA, avoidAllergens: ["gluten"] });
    await clearCart(ctx.db, relaxed);
    expect((await addToCart(ctx.db, relaxed, { dishId: UPMA })).items).toHaveLength(1);
  });
});

describe("updateCartItem", () => {
  it("sets an exact quantity, and zero removes the dish", async () => {
    const user = await bengaluru();
    await addToCart(ctx.db, user, { dishId: DOSA, quantity: 5 });
    await addToCart(ctx.db, user, { dishId: UPMA });
    const two = await updateCartItem(ctx.db, user, { dishId: DOSA, quantity: 2 });
    expect(two.total).toBe(2 * 343 + 343);
    const one = await updateCartItem(ctx.db, user, { dishId: DOSA, quantity: 0 });
    expect(one.items.map((i) => i.dishId)).toEqual([UPMA]);
    const none = await updateCartItem(ctx.db, user, { dishId: UPMA, quantity: 0 });
    expect(none).toMatchObject({ restaurant: null, items: [], total: 0, etaMinutes: null });
  });

  it("refuses a dish that isn't in the cart", async () => {
    const user = await bengaluru();
    await expect(updateCartItem(ctx.db, user, { dishId: DOSA, quantity: 2 })).rejects.toMatchObject(
      { code: "NOT_FOUND" },
    );
  });
});

it("keeps each user's cart separate", async () => {
  const [a, b] = [await bengaluru(), await bengaluru()];
  await addToCart(ctx.db, a, { dishId: DOSA });
  expect((await viewCart(ctx.db, b)).items).toEqual([]);
  await clearCart(ctx.db, b);
  expect((await viewCart(ctx.db, a)).items).toHaveLength(1);
});
