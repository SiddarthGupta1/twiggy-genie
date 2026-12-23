import { z } from "zod";
import { updateCartItem } from "@/lib/commerce/cart";
import { readBody, withUser } from "@/lib/http/api";

/** Sets the exact quantity. Zero removes the dish. */
export const PUT = withUser<{ dishId: string }>(async ({ db, user, request, params }) => {
  const { quantity } = await readBody(request, z.object({ quantity: z.number().int().min(0) }));
  return updateCartItem(db, user, { dishId: params.dishId, quantity });
});
