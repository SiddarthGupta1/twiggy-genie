import { cancelOrder } from "@/lib/commerce/orders";
import { withUser } from "@/lib/http/api";

export const POST = withUser<{ id: string }>(({ db, user, params }) =>
  cancelOrder(db, user, params.id),
);
