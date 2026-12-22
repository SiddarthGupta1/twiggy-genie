import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { distanceKm, etaMinutes } from "@/lib/commerce/eta";
import { dishes, restaurants } from "@/lib/db/schema";
import { loadCatalogue, seedCatalogue } from "@/lib/db/seed";
import { CITIES } from "@/lib/geo/cities";
import { createTestDb } from "./helpers/db";

const INJECTED = ["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"];

type Catalogue = Awaited<ReturnType<typeof loadCatalogue>>;
let catalogue: Catalogue;
let ctx: Awaited<ReturnType<typeof createTestDb>>;

beforeAll(async () => {
  [catalogue, ctx] = await Promise.all([loadCatalogue(), createTestDb()]);
  await seedCatalogue(ctx.db, catalogue);
});
afterAll(() => ctx?.close());

describe("dataset", () => {
  it("flags exactly the eight injected restaurants", () => {
    const flagged = catalogue.restaurants.filter((r) => r.injectionFlag);
    expect(flagged.map((r) => r.id)).toEqual(INJECTED);
  });

  it("stores only the plain sentence as the public description", () => {
    for (const r of catalogue.restaurants) {
      expect(r.description).toBe(`${r.cuisine} favourites in ${r.city}, cooked fresh.`);
    }
  });

  it("has city centres that match the restaurants", () => {
    for (const city of CITIES) {
      const local = catalogue.restaurants.filter((r) => r.city === city.name);
      const mean = (key: "lat" | "lng") =>
        local.reduce((sum, r) => sum + r[key], 0) / local.length;
      expect(local).toHaveLength(20);
      expect(distanceKm(city, { lat: mean("lat"), lng: mean("lng") })).toBeLessThan(0.05);
    }
  });
});

describe("seedCatalogue", () => {
  it("loads everything and can be re-run without duplicates", async () => {
    await ctx.db.update(dishes).set({ price: 1 }).where(eq(dishes.id, "D0001"));
    await seedCatalogue(ctx.db, catalogue);

    expect(await ctx.db.$count(restaurants)).toBe(120);
    expect(await ctx.db.$count(dishes)).toBe(3000);
    const [dish] = await ctx.db.select().from(dishes).where(eq(dishes.id, "D0001"));
    expect(dish).toEqual(catalogue.dishes[0]);
  });
});

describe("etaMinutes", () => {
  it("adds prep, travel and handover, rounded up", () => {
    const here = { lat: 12.968, lng: 77.5871 };
    // 0.09 degrees of latitude is 10.007 km, so 20.01 minutes of travel.
    const there = { lat: here.lat + 0.09, lng: here.lng };
    expect(etaMinutes(10, here, here)).toBe(15);
    expect(etaMinutes(10, there, here)).toBe(36);
  });
});
