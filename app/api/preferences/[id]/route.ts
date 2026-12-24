import { z } from "zod";
import { removePreference } from "@/lib/genie/memory";
import { withUser } from "@/lib/http/api";

/** Removes one thing Genie remembers. */
export const DELETE = withUser<{ id: string }>(
  async ({ db, user, params }) => {
    await removePreference(db, user.userId, z.uuid().parse(params.id));
    return { ok: true };
  },
  { sessionOnly: true },
);
