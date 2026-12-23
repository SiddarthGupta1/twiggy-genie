import { CartProvider } from "@/components/cart-provider";
import { SiteHeader } from "@/components/site-header";
import { requirePageUser } from "@/lib/auth/current-user";
import { viewCart } from "@/lib/commerce/cart";
import { getDb } from "@/lib/db/client";

export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requirePageUser();
  return (
    <CartProvider initial={await viewCart(getDb(), profile)}>
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{children}</main>
    </CartProvider>
  );
}
