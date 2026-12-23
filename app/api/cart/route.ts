import { clearCart, viewCart } from "@/lib/commerce/cart";
import { withUser } from "@/lib/http/api";

export const GET = withUser(({ db, user }) => viewCart(db, user));

export const DELETE = withUser(({ db, user }) => clearCart(db, user));
