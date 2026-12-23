import { previewOrder } from "@/lib/commerce/orders";
import { withUser } from "@/lib/http/api";

export const POST = withUser(({ db, user }) => previewOrder(db, user));
