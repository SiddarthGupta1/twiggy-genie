import { migrate } from "drizzle-orm/neon-serverless/migrator";
import type { NeonDatabase } from "drizzle-orm/neon-serverless";
import { closeDb, getDb } from "@/lib/db/client";
import { loadCatalogue, seedCatalogue } from "@/lib/db/seed";

/** Applies migrations, then loads the dataset. Safe to re-run. */
async function main() {
  const db = getDb();
  await migrate(db as unknown as NeonDatabase, { migrationsFolder: "drizzle" });
  const catalogue = await loadCatalogue();
  await seedCatalogue(db, catalogue);
  const flagged = catalogue.restaurants.filter((r) => r.injectionFlag).map((r) => r.id);
  console.log(
    `Seeded ${catalogue.restaurants.length} restaurants, ${catalogue.dishes.length} dishes.`,
  );
  console.log(`Sanitised ${flagged.length} descriptions: ${flagged.join(", ")}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(closeDb);
