import type { AuthInfo } from "@modelcontextprotocol/server";
import { resolveToken, type AuthedUser } from "@/lib/auth/tokens";
import { getDb } from "@/lib/db/client";

/** Turns a bearer token into its user. No match means a 401 before any tool runs. */
export async function verifyToken(_request: Request, token?: string) {
  const user = token ? await resolveToken(getDb(), token) : null;
  if (!token || !user) return undefined;
  return { token, clientId: user.userId, scopes: [], extra: { user } } satisfies AuthInfo;
}

/** The user verifyToken found for this request. */
export function userFrom(authInfo: AuthInfo | undefined): AuthedUser {
  const user = authInfo?.extra?.user as AuthedUser | undefined;
  if (!user) throw new Error("An MCP tool ran without a signed-in user.");
  return user;
}
