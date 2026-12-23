import { trackOrder } from "@/lib/commerce/orders";
import { withUser } from "@/lib/http/api";

export const GET = withUser<{ id: string }>(({ db, user, params }) =>
  trackOrder(db, user, params.id),
);
