import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { cache } from "react";
import { getDb, type Db } from "@/lib/db/client";
import { profiles, users } from "@/lib/db/schema";
import { readSession, SESSION_COOKIE } from "./session";
import { resolveToken, type AuthedUser } from "./tokens";

/** The user behind an API request: an MCP bearer token if one is sent, else the browser session. */
export async function authenticate(db: Db, request: NextRequest): Promise<AuthedUser | null> {
  const header = request.headers.get("authorization");
  if (header !== null) {
    const token = /^Bearer (\S+)$/i.exec(header)?.[1];
    return token ? resolveToken(db, token) : null;
  }
  const userId = await readSession(request.cookies.get(SESSION_COOKIE)?.value);
  if (!userId) return null;
  const [profile] = await db.select().from(profiles).where(eq(profiles.userId, userId));
  return profile ?? null;
}

/** The logged-in user for a page, or null. Cached so a layout and page share one lookup. */
export const getPageUser = cache(async () => {
  const userId = await readSession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!userId) return null;
  const [row] = await getDb()
    .select({ profile: profiles, name: users.name, email: users.email })
    .from(profiles)
    .innerJoin(users, eq(users.id, profiles.userId))
    .where(eq(profiles.userId, userId));
  return row ?? null;
});

export async function requirePageUser() {
  return (await getPageUser()) ?? redirect("/login");
}
