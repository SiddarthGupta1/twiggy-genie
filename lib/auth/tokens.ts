import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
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

const usable = () => and(isNull(apiTokens.revokedAt), gt(apiTokens.expiresAt, new Date()));

/** Apps the user has connected. The tokens themselves can't be shown again. */
export function listTokens(db: Db, userId: string) {
  return db
    .select({
      id: apiTokens.id,
      label: apiTokens.label,
      createdAt: apiTokens.createdAt,
      expiresAt: apiTokens.expiresAt,
    })
    .from(apiTokens)
    .where(and(eq(apiTokens.userId, userId), usable()))
    .orderBy(desc(apiTokens.createdAt));
}

/** Stops a token working straight away. Does nothing to another user's token. */
export async function revokeToken(db: Db, userId: string, id: string) {
  await db
    .update(apiTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiTokens.id, id), eq(apiTokens.userId, userId)));
}

/** For a token that was only needed for one job. */
export async function deleteToken(db: Db, token: string) {
  await db.delete(apiTokens).where(eq(apiTokens.tokenHash, hashToken(token)));
}

/** The user behind a bearer token, or null if it is unknown, expired or revoked. */
export async function resolveToken(db: Db, token: string): Promise<AuthedUser | null> {
  if (!token.startsWith(PREFIX)) return null;
  const [row] = await db
    .select({ profile: profiles })
    .from(apiTokens)
    .innerJoin(profiles, eq(profiles.userId, apiTokens.userId))
    .where(and(eq(apiTokens.tokenHash, hashToken(token)), usable()));
  return row?.profile ?? null;
}
