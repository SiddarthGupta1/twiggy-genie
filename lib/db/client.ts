import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

/** Driver-agnostic type, so services run on Neon in production and PGlite in tests. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

let cached: { db: Db; pool: Pool } | undefined;

function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.");
  }
  // The WebSocket pool, not the HTTP driver: place_order needs real transactions.
  // Opening a connection takes several round trips, so keep idle ones for a while.
  const pool = new Pool({ connectionString: url, idleTimeoutMillis: 60_000 });
  // Neon may close an idle connection. Without a listener, that error would crash the process.
  pool.on("error", (error: Error) =>
    console.warn("Idle database connection closed:", error.message),
  );
  return { db: drizzle(pool, { schema }) as unknown as Db, pool };
}

/** Connects on first use, so `next build` works without a database. */
export function getDb(): Db {
  cached ??= connect();
  return cached.db;
}

/** For scripts: lets the process exit. */
export async function closeDb() {
  await cached?.pool.end();
  cached = undefined;
}
