import { z } from "zod";
import { revokeToken } from "@/lib/auth/tokens";
import { withUser } from "@/lib/http/api";

/** Disconnects one app. */
export const DELETE = withUser<{ id: string }>(
  async ({ db, user, params }) => {
    await revokeToken(db, user.userId, z.uuid().parse(params.id));
    return { ok: true };
  },
  { sessionOnly: true },
);
