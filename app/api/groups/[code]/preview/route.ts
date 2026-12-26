import { previewGroupOrder } from "@/lib/commerce/groups";
import { withUser } from "@/lib/http/api";

/** For the host. The confirmation id it returns goes to POST /api/orders, like any other. */
export const POST = withUser<{ code: string }>(({ db, user, params }) =>
  previewGroupOrder(db, user, params.code),
);
