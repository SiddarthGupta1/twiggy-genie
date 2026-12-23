"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { OrderView } from "@/lib/commerce/orders";
import type { OrderStatus } from "@/lib/db/schema";
import { clockTime, rupees, STATUS_LABELS } from "@/lib/format";
import { api, asFailure } from "@/lib/http/client";

const REFRESH_MS = 5000;
const STAGES: OrderStatus[] = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

export function OrderTracker({ initial }: { initial: OrderView }) {
  const [order, setOrder] = useState(initial);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const active = order.minutesRemaining !== null;
  const { id } = order;

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      // A missed refresh is harmless: the next one catches up.
      api<OrderView>(`/api/orders/${id}`).then(setOrder, () => undefined);
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [active, id]);

  async function cancel() {
    setBusy(true);
    setMessage("");
    try {
      setOrder(await api<OrderView>(`/api/orders/${id}/cancel`, "POST"));
    } catch (error) {
      setMessage(asFailure(error).message);
    } finally {
      setBusy(false);
      setConfirmingCancel(false);
    }
  }

  const reachedAt = new Map(order.events.map((e) => [e.status, e.at]));
  const stages = order.status === "CANCELLED" ? order.events.map((e) => e.status) : STAGES;

  return (
    <div className="mx-auto max-w-lg">
      <Link href="/orders" className="link text-sm">
        All orders
      </Link>
      <h1 className="mt-2 text-3xl font-bold" aria-live="polite">
        {STATUS_LABELS[order.status]}
      </h1>
      <p className="text-muted mt-1">
        {order.restaurant.name}
        {order.minutesRemaining !== null && `, arriving in about ${order.minutesRemaining} min`}
      </p>

      <ol className="card mt-5 p-5">
        {stages.map((status, i) => {
          const at = reachedAt.get(status);
          const colour = status === "CANCELLED" ? "bg-chilli border-chilli" : "bg-leaf border-leaf";
          return (
            <li
              key={status}
              aria-current={status === order.status ? "step" : undefined}
              className="relative flex gap-4 pb-6 last:pb-0"
            >
              {i < stages.length - 1 && (
                <span aria-hidden className="bg-line absolute top-4 bottom-0 left-[7px] w-0.5" />
              )}
              <span
                aria-hidden
                className={`relative mt-1 size-4 shrink-0 rounded-full border-2 ${at ? colour : "border-line bg-surface"}`}
              />
              <span className={at ? "font-medium" : "text-muted"}>{STATUS_LABELS[status]}</span>
              {at && <span className="text-muted ml-auto text-sm">{clockTime(at)}</span>}
            </li>
          );
        })}
      </ol>

      <section className="card mt-4 p-5 text-sm">
        <h2 className="text-lg font-bold">Order details</h2>
        <ul className="mt-3 grid gap-2">
          {order.items.map((item) => (
            <li key={item.dishId} className="flex justify-between gap-4">
              <span>
                {item.quantity} × {item.name}
              </span>
              <span className="tabular-nums">{rupees(item.unitPrice * item.quantity)}</span>
            </li>
          ))}
        </ul>
        <p className="border-line mt-3 flex justify-between border-t pt-3 font-semibold">
          <span>Total</span>
          <span className="tabular-nums">{rupees(order.total)}</span>
        </p>
        <p className="text-muted mt-3">Delivering to {order.deliveryAddress}</p>
      </section>

      {message && (
        <p role="alert" className="bg-chilli-soft text-chilli mt-4 rounded-lg p-3 text-sm">
          {message}
        </p>
      )}
      {order.canCancel && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {confirmingCancel ? (
            <>
              <button type="button" className="btn btn-danger" disabled={busy} onClick={cancel}>
                Yes, cancel it
              </button>
              <button
                type="button"
                className="btn btn-quiet"
                disabled={busy}
                onClick={() => setConfirmingCancel(false)}
              >
                Keep order
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => setConfirmingCancel(true)}
            >
              Cancel order
            </button>
          )}
        </div>
      )}
    </div>
  );
}
