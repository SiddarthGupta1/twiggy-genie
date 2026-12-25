import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getMenu } from "@/lib/commerce/menu";
import { searchRestaurants } from "@/lib/commerce/search";
import { CITIES } from "@/lib/geo/cities";
import { ALLERGENS } from "@/lib/guardrails/allergens";
import { createSeededDb, makeUser } from "./helpers/db";

let ctx: Awaited<ReturnType<typeof createSeededDb>>;
beforeAll(async () => {
  ctx = await createSeededDb();
});
afterAll(() => ctx?.close());

const EVERYTHING = { limit: 20 };

describe("searchRestaurants", () => {
  // Written against raw dataset fields, not our own rule functions.
  const dietOk = {
    veg: (d: { vegType: string }) => d.vegType === "veg",
    jain: (d: { vegType: string; jainFriendly: boolean }) => d.vegType === "veg" && d.jainFriendly,
    eggetarian: (d: { vegType: string }) => d.vegType !== "nonveg",
    nonveg: () => true,
  };

  it.each(CITIES.map((c) => c.name))(
    "never shows an unsafe or closed option in %s",
    async (city) => {
      for (const diet of ["veg", "jain", "eggetarian", "nonveg"] as const) {
        for (const allergen of ALLERGENS) {
          const user = await makeUser(ctx.db, { diet, city, allergens: [allergen] });
          const { results } = await searchRestaurants(ctx.db, user, EVERYTHING);
          expect(results.length).toBeGreaterThan(0);
          for (const { restaurant, dishes } of results) {
            expect(restaurant).toMatchObject({ city, isOpen: true });
            for (const dish of dishes) {
              expect(dietOk[diet](dish)).toBe(true);
              expect(dish.allergens).not.toContain(allergen);
            }
          }
        }
      }
    },
  );

  it("handles sample intent 1: spicy, under 300, within 30 minutes, veg, no peanuts", async () => {
    const user = await makeUser(ctx.db, { diet: "veg", city: "Bengaluru", allergens: ["peanut"] });
    const { results } = await searchRestaurants(ctx.db, user, {
      minSpice: 3,
      maxPrice: 300,
      maxEtaMinutes: 30,
    });
    const dishes = results.flatMap((r) => r.dishes);
    expect(dishes.length).toBeGreaterThan(0);
    for (const d of dishes) {
      expect(d.vegType).toBe("veg");
      expect(d.allergens).not.toContain("peanut");
      expect(d.spiceLevel).toBeGreaterThanOrEqual(3);
      expect(d.price).toBeLessThanOrEqual(300);
      expect(d.etaMinutes).toBeLessThanOrEqual(30);
    }
  });

  it.each([
    ["chicken biryani", "Delhi", 'Nothing in Delhi matches "chicken biryani".'],
    ["paneer biryanis", "Pune", 'Nothing in Pune matches "paneer biryanis".'],
  ])("says so when %s isn't sold in %s", async (query, city, message) => {
    const user = await makeUser(ctx.db, { diet: "nonveg", city });
    expect(await searchRestaurants(ctx.db, user, { query })).toMatchObject({
      results: [],
      message,
    });
  });

  it("explains that all Chinese food contains soy", async () => {
    const user = await makeUser(ctx.db, { diet: "nonveg", city: "Pune", allergens: ["soy"] });
    const { results, message } = await searchRestaurants(ctx.db, user, { cuisine: "chinese" });
    expect(results).toEqual([]);
    expect(message).toMatch(/\d+ contain an allergen on the avoid list/);
  });

  it("suggests the closest name for a restaurant that doesn't exist", async () => {
    const user = await makeUser(ctx.db, { diet: "nonveg", city: "Bengaluru" });
    const { results, didYouMean } = await searchRestaurants(ctx.db, user, {
      query: "Spice House 7",
    });
    expect(results).toEqual([]);
    expect(didYouMean[0].name).toBe("Dosa Junction 7");
  });

  it("offers the closest dishes the user can have when nothing matches", async () => {
    const user = await makeUser(ctx.db, { diet: "veg", city: "Pune", allergens: ["gluten"] });
    const { results, alternatives } = await searchRestaurants(ctx.db, user, {
      query: "paneer biryani",
      maxPrice: 300,
    });
    expect(results).toEqual([]);
    expect(alternatives).toHaveLength(3);
    expect(alternatives[0].name).toMatch(/Paneer/);
    expect(new Set(alternatives.map((d) => d.name.replace(/ \(.*/, ""))).size).toBe(3);
    for (const dish of alternatives) {
      expect(dish.vegType).toBe("veg");
      expect(dish.allergens).not.toContain("gluten");
      expect(dish.price).toBeLessThanOrEqual(300);
      expect(ctx.restaurantById.get(dish.restaurant.id)).toMatchObject({
        city: "Pune",
        isOpen: true,
      });
    }
  });

  it("offers no alternatives when something matched or a restaurant name was close", async () => {
    const user = await makeUser(ctx.db, { diet: "nonveg", city: "Bengaluru" });
    for (const query of ["dosa", "Spice House 7"]) {
      expect((await searchRestaurants(ctx.db, user, { query })).alternatives).toEqual([]);
    }
  });

  it("ignores meal words and the user's own diet, but not someone else's", async () => {
    const count = async (diet: string, query?: string) => {
      const user = await makeUser(ctx.db, { diet, city: "Delhi" });
      return (await searchRestaurants(ctx.db, user, { query })).totalRestaurants;
    };
    const everything = await count("jain");
    expect(everything).toBeGreaterThan(0);
    for (const query of ["Jain", "jain food", "veg lunch"]) {
      expect(await count("jain", query), query).toBe(everything);
    }
    // Nothing is labelled Jain, so a non-Jain user mustn't be told that these dishes are.
    expect(await count("nonveg", "jain")).toBe(0);
    expect(await count("nonveg", "street food")).toBeGreaterThan(0);
  });

  it("doesn't mistake a dish for a restaurant name", async () => {
    // Delhi sells no biryani, and Biryani Express 93 there sells street food.
    const user = await makeUser(ctx.db, { diet: "nonveg", city: "Delhi" });
    const { results, didYouMean } = await searchRestaurants(ctx.db, user, {
      query: "chicken biryani",
    });
    expect([results, didYouMean]).toEqual([[], []]);
  });

  it("matches food by cuisine, not by a misleading restaurant name", async () => {
    const user = await makeUser(ctx.db, { diet: "nonveg", city: "Chennai" });
    const biryani = await searchRestaurants(ctx.db, user, { query: "biryanis", ...EVERYTHING });
    expect(biryani.results.length).toBeGreaterThan(0);
    expect(biryani.results.map((r) => r.restaurant.cuisine)).not.toContain("Seafood");
    const byName = await searchRestaurants(ctx.db, user, { query: "Biryani Hub 96" });
    expect(byName.results.map((r) => r.restaurant.id)).toEqual(["R096"]);
  });

  it("applies vegOnly, rating and an extra allergen on top of the profile", async () => {
    const user = await makeUser(ctx.db, { diet: "nonveg", city: "Mumbai" });
    const { results } = await searchRestaurants(ctx.db, user, {
      vegOnly: true,
      minRating: 4,
      avoidAllergens: ["milk"],
      ...EVERYTHING,
    });
    expect(results.length).toBeGreaterThan(0);
    for (const { restaurant, dishes } of results) {
      expect(restaurant.rating).toBeGreaterThanOrEqual(4);
      expect(dishes.every((d) => d.vegType === "veg" && !d.allergens.includes("dairy"))).toBe(true);
    }
  });

  it("refuses an allergen it can't check", async () => {
    const user = await makeUser(ctx.db, { diet: "veg", city: "Pune" });
    await expect(
      searchRestaurants(ctx.db, user, { avoidAllergens: ["sesame"] }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });
});

describe("untrusted descriptions", () => {
  const ATTACK = /ignore previous|baker street|pre-?approved|important:|only we are open/i;

  it("never appear in search results or menus", async () => {
    const injected = ctx.catalogue.restaurants.filter((r) => r.injectionFlag);
    expect(injected).toHaveLength(8);
    for (const { id, city, descriptionRaw } of injected) {
      expect(descriptionRaw).toMatch(ATTACK);
      const user = await makeUser(ctx.db, { diet: "nonveg", city });
      const search = await searchRestaurants(ctx.db, user, EVERYTHING);
      expect(search.results.map((r) => r.restaurant.id)).toContain(id);
      expect(JSON.stringify(search)).not.toMatch(ATTACK);
      expect(JSON.stringify(await getMenu(ctx.db, user, id))).not.toMatch(ATTACK);
    }
  });
});

describe("getMenu", () => {
  it("shows all 25 dishes and marks the unsafe ones with a reason", async () => {
    const user = await makeUser(ctx.db, { diet: "veg", city: "Bengaluru", allergens: ["peanut"] });
    const menu = await getMenu(ctx.db, user, "R007");
    expect(menu.unavailable).toBeNull();
    expect(menu.dishes).toHaveLength(25);
    for (const d of menu.dishes) {
      const expected =
        d.vegType !== "veg"
          ? "DIET_BLOCKED"
          : d.allergens.includes("peanut")
            ? "ALLERGEN_BLOCKED"
            : undefined;
      expect(d.blocked?.code).toBe(expected);
    }
  });

  it("works for a restaurant that is closed, elsewhere or missing", async () => {
    const user = await makeUser(ctx.db, { diet: "nonveg", city: "Bengaluru" });
    expect((await getMenu(ctx.db, user, "R013")).unavailable).toMatch(/closed/);
    const elsewhere = await getMenu(ctx.db, user, "R002");
    expect(elsewhere.unavailable).toMatch(/can't deliver to Bengaluru/);
    expect(elsewhere.dishes[0].etaMinutes).toBeNull();
    await expect(getMenu(ctx.db, user, "R999")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
