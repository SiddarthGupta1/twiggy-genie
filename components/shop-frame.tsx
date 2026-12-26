import type { ReactNode } from "react";
import type { AuthedUser } from "@/lib/auth/tokens";
import { viewCart } from "@/lib/commerce/cart";
import { getDb } from "@/lib/db/client";
import { CartProvider } from "./cart-provider";
import { SiteHeader } from "./site-header";

/** The header, cart and page width that every logged-in page shares. */
export async function ShopFrame({ user, children }: { user: AuthedUser; children: ReactNode }) {
  return (
    <CartProvider initial={await viewCart(getDb(), user)}>
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{children}</main>
    </CartProvider>
  );
}
