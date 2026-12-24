"use client";

import Link from "next/link";
import { rupees, STATUS_LABELS } from "@/lib/format";
import type { Preview } from "@/lib/genie/trace";
import { useLiveOrder } from "../use-live-order";

/** The exact order the server froze. It is drawn from the tool result, not from what Genie wrote. */
export function PreviewCard({ preview }: { preview: Preview }) {
  return (
    <section aria-label="Order to confirm" className="card p-4 text-sm">
      <h3 className="text-base font-bold">{preview.restaurant.name}</h3>
      <ul className="mt-2 grid gap-1">
        {preview.items.map((item) => (
          <li key={item.dish_id} className="flex justify-between gap-4">
            <span>
              {item.quantity} × {item.name}
            </span>
            <span className="tabular-nums">{rupees(item.unit_price * item.quantity)}</span>
          </li>
        ))}
      </ul>
      <dl className="border-line mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 border-t pt-3">
        <dt className="font-semibold">Total</dt>
        <dd className="text-right font-semibold tabular-nums">{rupees(preview.total)}</dd>
        <dt className="text-muted">Arrives in about</dt>
        <dd className="text-right">{preview.eta_minutes} min</dd>
        <dt className="text-muted">Deliver to</dt>
        <dd className="text-right break-words">{preview.delivery_address}</dd>
      </dl>
      {(preview.high_value || preview.over_budget) && (
        <p className="text-chilli mt-2">
          Above {preview.high_value ? "₹2,000" : `your ${rupees(preview.budget ?? 0)} budget`}.
          You&apos;ll be asked twice.
        </p>
      )}
    </section>
  );
}

/** A placed order. The server pushes each new status, so it changes without a refresh. */
export function LiveOrderCard({ id }: { id: string }) {
  const [order] = useLiveOrder(id, null);
  return (
    <section aria-label="Your order" className="card border-leaf p-4 text-sm">
      <p role="status" className="flex items-center gap-2 text-base font-bold">
        {order && order.minutesRemaining !== null && (
          <span aria-hidden className="relative flex size-2.5">
            <span className="bg-leaf absolute size-full rounded-full opacity-60 motion-safe:animate-ping" />
            <span className="bg-leaf relative size-2.5 rounded-full" />
          </span>
        )}
        {order ? STATUS_LABELS[order.status] : "Getting the latest status…"}
      </p>
      {order && (
        <p className="text-muted mt-1">
          {order.restaurant.name}, {rupees(order.total)}
          {order.minutesRemaining !== null && `, arriving in about ${order.minutesRemaining} min`}
        </p>
      )}
      <Link href={`/orders/${id}`} className="link mt-2 inline-block">
        See the order
      </Link>
    </section>
  );
}
