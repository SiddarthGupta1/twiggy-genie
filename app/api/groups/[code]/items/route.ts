import { z } from "zod";
import { setGroupItem } from "@/lib/commerce/groups";
import { readBody, withUser } from "@/lib/http/api";

const input = z.object({ dishId: z.string(), quantity: z.number().int().min(0) });

/** Sets how many of a dish this person wants. */
export const PUT = withUser<{ code: string }>(async ({ db, user, request, params }) =>
  setGroupItem(db, user, params.code, await readBody(request, input)),
);
