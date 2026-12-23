import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OrderTracker } from "@/components/order-tracker";
import { requirePageUser } from "@/lib/auth/current-user";
import { CommerceError } from "@/lib/commerce/errors";
import { trackOrder } from "@/lib/commerce/orders";
import { getDb } from "@/lib/db/client";

export const metadata: Metadata = { title: "Track order" };

export default async function OrderPage({ params }: PageProps<"/orders/[id]">) {
  const { profile } = await requirePageUser();
  const { id } = await params;
  const order = await trackOrder(getDb(), profile, id).catch((error: unknown) => {
    if (error instanceof CommerceError && error.code === "NOT_FOUND") notFound();
    throw error;
  });
  return <OrderTracker initial={order} />;
}
