import { z } from "zod";
import { listOrders, placeOrder } from "@/lib/commerce/orders";
import { readBody, withUser } from "@/lib/http/api";

const placeInput = z.object({
  confirmationId: z.string(),
  acknowledgeTotal: z.number().int().optional(),
});

export const GET = withUser(({ db, user }) => listOrders(db, user));

export const POST = withUser(async ({ db, user, request }) =>
  placeOrder(db, user, await readBody(request, placeInput)),
);
