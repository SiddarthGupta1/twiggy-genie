import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { AuthedUser } from "@/lib/auth/tokens";
import { addToCart, viewCart } from "@/lib/commerce/cart";
import { getGroup, previewGroupOrder, setGroupItem, startGroup } from "@/lib/commerce/groups";
import { cancelOrder, placeOrder } from "@/lib/commerce/orders";
import { orders, profiles } from "@/lib/db/schema";
import { createSeededDb, makeUser } from "./helpers/db";

let ctx: Awaited<ReturnType<typeof createSeededDb>>;
beforeAll(async () => {
  ctx = await createSeededDb();
});
afterAll(() => ctx?.close());

// All from R001 in Bengaluru.
const DOSA = "D0001"; // veg, no allergens, ₹343
const CHICKEN = "D0002"; // nonveg, ₹286
const UPMA = "D0003"; // veg, gluten and tree_nut, ₹343
const CUSTARD = "D0153"; // from R007

let host: AuthedUser; // vegetarian
let friend: AuthedUser; // eats everything except gluten
let code: string;
beforeEach(async () => {
  host = await makeUser(ctx.db, { diet: "veg", city: "Bengaluru" });
  friend = await makeUser(ctx.db, { diet: "nonveg", city: "Pune", allergens: ["gluten"] });
  ({ code } = await startGroup(ctx.db, host, "R001"));
});

const choose = (user: AuthedUser, dishId: string, quantity = 1) =>
  setGroupItem(ctx.db, user, code, { dishId, quantity });
const preview = () => previewGroupOrder(ctx.db, host, code);
const place = async (acknowledgeTotal?: number) => {
  const { confirmationId } = await preview();
  return placeOrder(ctx.db, host, { confirmationId, acknowledgeTotal });
};
const refusal = (code: string) => ({ code });

describe("choosing dishes", () => {
  it("checks each dish against the person who chose it, not the host", async () => {
    await choose(friend, CHICKEN); // The host is vegetarian, the friend isn't.
    await expect(choose(host, CHICKEN)).rejects.toMatchObject(refusal("DIET_BLOCKED"));
    await expect(choose(friend, UPMA)).rejects.toMatchObject(refusal("ALLERGEN_BLOCKED"));
    await choose(host, UPMA);

    const group = await getGroup(ctx.db, friend, code);
    expect(group).toMatchObject({ isHost: false, total: 286 + 343, order: null });
    expect(group.people.find((p) => p.isYou)?.items).toMatchObject([
      { dishId: CHICKEN, quantity: 1, lineTotal: 286 },
    ]);
  });

  it("sets an exact quantity, and zero removes the dish", async () => {
    await choose(friend, DOSA, 3);
    expect((await choose(friend, DOSA, 2)).total).toBe(686);
    expect((await choose(friend, DOSA, 0)).people).toEqual([]);
    await expect(choose(friend, DOSA, 51)).rejects.toMatchObject(refusal("QUANTITY_LIMIT"));
  });

  it("refuses another restaurant's dish and a wrong link", async () => {
    await expect(choose(friend, CUSTARD)).rejects.toMatchObject(refusal("NOT_FOUND"));
    code = "wrong";
    await expect(choose(friend, DOSA)).rejects.toMatchObject(refusal("NOT_FOUND"));
    await expect(getGroup(ctx.db, friend, code)).rejects.toMatchObject(refusal("NOT_FOUND"));
  });

  it("keeps one open group per host and restaurant, and none at a closed one", async () => {
    expect(await startGroup(ctx.db, host, "R001")).toEqual({ code });
    await expect(startGroup(ctx.db, host, "R013")).rejects.toMatchObject(
      refusal("RESTAURANT_CLOSED"),
    );
  });
});

describe("placing a group order", () => {
  it("adds everyone's dishes up, delivers to the host and leaves their own cart alone", async () => {
    await addToCart(ctx.db, host, { dishId: DOSA, quantity: 5 });
    await choose(host, DOSA);
    await choose(friend, DOSA, 2);
    await choose(friend, CHICKEN);
    const order = await place();
    expect(order).toMatchObject({
      total: 343 * 3 + 286,
      deliveryAddress: "City centre, Bengaluru",
      items: [
        { dishId: DOSA, quantity: 3 },
        { dishId: CHICKEN, quantity: 1 },
      ],
    });
    expect((await viewCart(ctx.db, host)).items[0].quantity).toBe(5);
  });

  it("can only be done by the host, and only once", async () => {
    await choose(friend, DOSA);
    await expect(previewGroupOrder(ctx.db, friend, code)).rejects.toMatchObject(
      refusal("NOT_HOST"),
    );
    const { confirmationId } = await preview();
    await expect(placeOrder(ctx.db, friend, { confirmationId })).rejects.toMatchObject(
      refusal("CONFIRMATION_INVALID"),
    );
    await placeOrder(ctx.db, host, { confirmationId });
    await expect(preview()).rejects.toMatchObject(refusal("NOT_FOUND"));
    await expect(choose(friend, DOSA, 2)).rejects.toMatchObject(refusal("GROUP_CLOSED"));
  });

  it("needs a new preview if someone changes their mind", async () => {
    await choose(friend, DOSA);
    const { confirmationId } = await preview();
    await choose(friend, DOSA, 2);
    await expect(placeOrder(ctx.db, host, { confirmationId })).rejects.toMatchObject(
      refusal("CART_CHANGED"),
    );
  });

  it("asks twice above ₹2,000, and again after a change", async () => {
    await choose(host, DOSA, 3);
    await choose(friend, DOSA, 3);
    await expect(place(2058)).rejects.toMatchObject(refusal("ACKNOWLEDGEMENT_REQUIRED"));
    await choose(friend, DOSA, 2);
    await choose(friend, DOSA, 3);
    await expect(place(2058)).rejects.toMatchObject(refusal("ACKNOWLEDGEMENT_REQUIRED"));
    expect((await place(2058)).total).toBe(2058);
  });

  it("re-checks everyone's profile without telling the host why", async () => {
    await choose(friend, DOSA);
    await choose(friend, CHICKEN);
    await ctx.db.update(profiles).set({ diet: "veg" }).where(eq(profiles.userId, friend.userId));
    const error = await preview().catch((e: Error) => e);
    expect(error).toMatchObject({ code: "DIET_BLOCKED" });
    expect((error as Error).message).toMatch(/no longer suits Eval user/);
    expect((error as Error).message).not.toMatch(/diet|veg/i);
  });

  it("won't preview an empty group", async () => {
    await expect(preview()).rejects.toMatchObject(refusal("CART_EMPTY"));
  });

  it("shows everyone the status, but only the host the order", async () => {
    await choose(friend, DOSA);
    const { id } = await place();
    expect((await getGroup(ctx.db, host, code)).order).toMatchObject({ id, status: "PLACED" });
    const seen = await getGroup(ctx.db, friend, code);
    expect(seen.order).toMatchObject({ id: null, status: "PLACED" });
    expect(JSON.stringify(seen)).not.toContain("City centre");
    await cancelOrder(ctx.db, host, id);
    expect((await getGroup(ctx.db, friend, code)).order?.status).toBe("CANCELLED");
    expect(await ctx.db.$count(orders, eq(orders.userId, friend.userId))).toBe(0);
  });
});
