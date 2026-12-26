import { z } from "zod";
import { startGroup } from "@/lib/commerce/groups";
import { readBody, withUser } from "@/lib/http/api";

/** Starts a group order and returns the code for its link. */
export const POST = withUser(async ({ db, user, request }) => {
  const { restaurantId } = await readBody(request, z.object({ restaurantId: z.string() }));
  return startGroup(db, user, restaurantId);
});
