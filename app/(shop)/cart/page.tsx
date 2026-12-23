import type { Metadata } from "next";
import { CartPanel } from "@/components/cart-panel";
import { requirePageUser } from "@/lib/auth/current-user";

export const metadata: Metadata = { title: "Cart" };

export default async function CartPage() {
  await requirePageUser();
  return (
    <div className="mx-auto max-w-lg">
      <h1 className="sr-only">Cart</h1>
      <CartPanel />
    </div>
  );
}
