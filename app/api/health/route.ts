import { getDb } from "@/lib/db/client";
import { dishes, restaurants } from "@/lib/db/schema";

/** Confirms the deployment can reach a seeded database. */
export async function GET() {
  try {
    const db = getDb();
    const [restaurantCount, dishCount] = await Promise.all([
      db.$count(restaurants),
      db.$count(dishes),
    ]);
    const ok = restaurantCount > 0 && dishCount > 0;
    return Response.json(
      { ok, restaurants: restaurantCount, dishes: dishCount },
      { status: ok ? 200 : 503 },
    );
  } catch (error) {
    console.error("Health check failed", error);
    return Response.json({ ok: false, error: "Database unavailable" }, { status: 503 });
  }
}
