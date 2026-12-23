import { z } from "zod";
import { addToCart } from "@/lib/commerce/cart";
import { readBody, withUser } from "@/lib/http/api";

const addInput = z.object({
  dishId: z.string(),
  quantity: z.number().int().optional(),
  avoidAllergens: z.array(z.string()).optional(),
});

export const POST = withUser(async ({ db, user, request }) =>
  addToCart(db, user, await readBody(request, addInput)),
);
