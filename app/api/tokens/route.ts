import { z } from "zod";
import { issueToken } from "@/lib/auth/tokens";
import { readBody, withUser } from "@/lib/http/api";

const TOKEN_TTL_DAYS = 90;
const input = z.object({ label: z.string().trim().min(1).max(40) });

/** Creates an MCP token for one app. The reply is the only time the token is shown. */
export const POST = withUser(
  async ({ db, user, request }) => {
    const { label } = await readBody(request, input);
    return { token: await issueToken(db, user.userId, { label, ttlDays: TOKEN_TTL_DAYS }) };
  },
  { sessionOnly: true },
);
