import { randomUUID } from "node:crypto";
import type { Db } from "@/lib/db/client";
import { profiles, users } from "@/lib/db/schema";
import type { ProfileInput } from "./profile";
import { issueToken } from "./tokens";

const EVAL_TOKEN_TTL_DAYS = 7;

/** Creates a fresh, isolated user for one automated test and returns its MCP token. */
export async function createEvalUser(db: Db, profile: ProfileInput): Promise<string> {
  const { city } = profile;
  return db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({ email: `eval-${randomUUID()}@eval.invalid`, name: "Eval user", isEval: true })
      .returning({ id: users.id });
    await tx.insert(profiles).values({
      userId: user.id,
      diet: profile.diet,
      allergens: profile.allergens,
      city: city.name,
      addressText: `City centre, ${city.name}`,
      lat: city.lat,
      lng: city.lng,
      defaultBudget: profile.budget ?? null,
    });
    return issueToken(tx, user.id, { label: "eval", ttlDays: EVAL_TOKEN_TTL_DAYS });
  });
}
