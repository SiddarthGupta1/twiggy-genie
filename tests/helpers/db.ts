import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { createEvalUser } from "@/lib/auth/eval-user";
import { profileInput } from "@/lib/auth/profile";
import { resolveToken, type AuthedUser } from "@/lib/auth/tokens";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { loadCatalogue, seedCatalogue } from "@/lib/db/seed";

/** Real Postgres in memory, built from the same migrations as production. */
export async function createTestDb() {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  return { db: db as unknown as Db, close: () => client.close() };
}

/** A test database holding the full dataset. */
export async function createSeededDb() {
  const [catalogue, ctx] = await Promise.all([loadCatalogue(), createTestDb()]);
  await seedCatalogue(ctx.db, catalogue);
  const restaurantById = new Map(catalogue.restaurants.map((r) => [r.id, r]));
  return { ...ctx, catalogue, restaurantById };
}

export async function makeUser(
  db: Db,
  profile: { diet: string; city: string; allergens?: string[]; budget?: number },
): Promise<AuthedUser> {
  const token = await createEvalUser(db, profileInput.parse(profile));
  return (await resolveToken(db, token))!;
}
