import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { apiTokens, profiles } from "@/lib/db/schema";

const PREFIX = "twg_";

export type AuthedUser = typeof profiles.$inferSelect;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Returns the raw token. This is the only time it exists outside the caller. */
export async function issueToken(
  db: Db,
  userId: string,
  { label, ttlDays }: { label: string; ttlDays: number },
): Promise<string> {
  const token = PREFIX + randomBytes(32).toString("base64url");
  await db.insert(apiTokens).values({
    userId,
    label,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000),
  });
  return token;
}

/** The user behind a bearer token, or null if it is unknown, expired or revoked. */
export async function resolveToken(db: Db, token: string): Promise<AuthedUser | null> {
  if (!token.startsWith(PREFIX)) return null;
  const [row] = await db
    .select({ profile: profiles })
    .from(apiTokens)
    .innerJoin(profiles, eq(profiles.userId, apiTokens.userId))
    .where(
      and(
        eq(apiTokens.tokenHash, hashToken(token)),
        isNull(apiTokens.revokedAt),
        gt(apiTokens.expiresAt, new Date()),
      ),
    );
  return row?.profile ?? null;
}
