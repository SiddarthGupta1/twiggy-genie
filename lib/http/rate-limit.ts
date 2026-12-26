import { createHmac } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { rateLimits } from "@/lib/db/schema";

/** Generous for people and test scripts, and too slow for guessing passwords or filling the database. */
const LIMITS = {
  login: { max: 10, minutes: 15 },
  signup: { max: 10, minutes: 60 },
  evalToken: { max: 300, minutes: 60 },
  chat: { max: 30, minutes: 10 },
} as const;

type Action = keyof typeof LIMITS;

export class TooManyRequests extends Error {
  constructor(readonly retryAfterSeconds: number) {
    const minutes = Math.ceil(retryAfterSeconds / 60);
    super(`Too many tries. Wait ${minutes} ${minutes === 1 ? "minute" : "minutes"} and try again.`);
  }
}

/** The caller's address. Vercel sets this header itself, so a visitor can't fake it there. */
export function callerOf(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
}

/** Keyed hash, so the table holds no addresses or emails. */
function keyFor(action: Action, who: string): string {
  return createHmac("sha256", process.env.SESSION_SECRET ?? "")
    .update(`${action}:${who.toLowerCase()}`)
    .digest("hex");
}

/**
 * Counts one try and throws once there are too many. The count is in Postgres because each
 * serverless instance has its own memory.
 */
export async function limitTries(db: Db, action: Action, who: string, now = new Date()) {
  const { max, minutes } = LIMITS[action];
  const resetsAt = new Date(now.getTime() + minutes * 60_000);
  const over = sql`${rateLimits.resetsAt} <= ${now.toISOString()}::timestamptz`;
  const [row] = await db
    .insert(rateLimits)
    .values({ key: keyFor(action, who), tries: 1, resetsAt })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        tries: sql`case when ${over} then 1 else ${rateLimits.tries} + 1 end`,
        resetsAt: sql`case when ${over} then excluded.resets_at else ${rateLimits.resetsAt} end`,
      },
    })
    .returning();
  if (row.tries > max) {
    throw new TooManyRequests(Math.ceil((row.resetsAt.getTime() - now.getTime()) / 1000));
  }
}

/** Starts the count again, for example after the right password. */
export async function clearTries(db: Db, action: Action, who: string) {
  await db.delete(rateLimits).where(eq(rateLimits.key, keyFor(action, who)));
}
