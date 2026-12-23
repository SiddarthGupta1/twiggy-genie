import type { Metadata } from "next";
import Link from "next/link";
import { requirePageUser } from "@/lib/auth/current-user";
import { listOrders } from "@/lib/commerce/orders";
import { getDb } from "@/lib/db/client";
import { clockTime, rupees, shortDate, STATUS_LABELS } from "@/lib/format";

export const metadata: Metadata = { title: "Orders" };

export default async function OrdersPage() {
  const { profile } = await requirePageUser();
  const orders = await listOrders(getDb(), profile);
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-3xl font-bold">Orders</h1>
      {orders.length === 0 ? (
        <p className="text-muted mt-3">
          You haven&apos;t ordered yet.{" "}
          <Link href="/restaurants" className="link">
            Find something to eat
          </Link>
        </p>
      ) : (
        <ul className="mt-5 grid gap-3">
          {orders.map((order) => (
            <li key={order.id}>
              <Link href={`/orders/${order.id}`} className="card hover:border-leaf block p-4">
                <span className="flex justify-between gap-4 font-semibold">
                  <span>{order.restaurant.name}</span>
                  <span className="tabular-nums">{rupees(order.total)}</span>
                </span>
                <span className="mt-1 block text-sm">
                  {order.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}
                </span>
                <span className="text-muted mt-1 block text-sm">
                  {STATUS_LABELS[order.status]}. Ordered {shortDate(order.placedAt)},{" "}
                  {clockTime(order.placedAt)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
