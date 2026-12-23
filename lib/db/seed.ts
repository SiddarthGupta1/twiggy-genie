import { readFile } from "node:fs/promises";
import path from "node:path";
import { getTableColumns, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { z } from "zod";
import { ALLERGENS } from "@/lib/guardrails/allergens";
import { sanitizeDescription } from "@/lib/guardrails/injection";
import type { Db } from "./client";
import { dishes, restaurants, vegTypeEnum } from "./schema";

const BATCH_SIZE = 500;

const restaurantRow = z.object({
  id: z.string().regex(/^R\d{3}$/),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  description: z.string(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number(),
  open_hours: z.string(),
  is_open: z.boolean(),
  price_band: z.number().int(),
});

const dishRow = z.object({
  id: z.string().regex(/^D\d{4}$/),
  restaurant_id: z.string(),
  name: z.string(),
  veg_type: z.enum(vegTypeEnum.enumValues),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  // An allergen we don't know would slip past the guardrail, so refuse to load it.
  allergens: z.array(z.enum(ALLERGENS)),
  price: z.number().int().positive(),
  prep_minutes: z.number().int().positive(),
  rating: z.number(),
});

/** Reads and validates the dataset, sanitising descriptions on the way in. */
export async function loadCatalogue(dir = path.join(process.cwd(), "data")) {
  const read = async (file: string): Promise<unknown> =>
    JSON.parse(await readFile(path.join(dir, file), "utf8"));
  const [rawRestaurants, rawDishes] = await Promise.all([
    read("restaurants.json"),
    read("dishes.json"),
  ]);

  return {
    restaurants: z
      .array(restaurantRow)
      .parse(rawRestaurants)
      .map((r) => {
        const description = sanitizeDescription(r.description);
        return {
          id: r.id,
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          description: description.text,
          descriptionRaw: r.description,
          injectionFlag: description.flagged,
          lat: r.lat,
          lng: r.lng,
          rating: r.rating,
          openHours: r.open_hours,
          isOpen: r.is_open,
          priceBand: r.price_band,
        };
      }),
    dishes: z
      .array(dishRow)
      .parse(rawDishes)
      .map((d) => ({
        id: d.id,
        restaurantId: d.restaurant_id,
        name: d.name,
        vegType: d.veg_type,
        jainFriendly: d.jain_friendly,
        spiceLevel: d.spice_level,
        allergens: d.allergens,
        price: d.price,
        prepMinutes: d.prep_minutes,
        rating: d.rating,
      })),
  };
}

/** `SET col = excluded.col` for every column except the id. */
function overwriteAll(table: PgTable) {
  return Object.fromEntries(
    Object.entries(getTableColumns(table))
      .filter(([key]) => key !== "id")
      .map(([key, column]) => [key, sql.raw(`excluded."${column.name}"`)]),
  );
}

/** Safe to re-run: existing rows are updated in place, so carts and orders survive. */
export async function seedCatalogue(db: Db, catalogue: Awaited<ReturnType<typeof loadCatalogue>>) {
  await db.transaction(async (tx) => {
    await tx
      .insert(restaurants)
      .values(catalogue.restaurants)
      .onConflictDoUpdate({ target: restaurants.id, set: overwriteAll(restaurants) });
    for (let i = 0; i < catalogue.dishes.length; i += BATCH_SIZE) {
      await tx
        .insert(dishes)
        .values(catalogue.dishes.slice(i, i + BATCH_SIZE))
        .onConflictDoUpdate({ target: dishes.id, set: overwriteAll(dishes) });
    }
  });
}
