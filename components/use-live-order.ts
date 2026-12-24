"use client";

import { useEffect, useState } from "react";
import type { OrderView } from "@/lib/commerce/orders";

/** Keeps an order up to date from the server's event stream until it is delivered or cancelled. */
export function useLiveOrder(id: string, initial: OrderView | null) {
  const [order, setOrder] = useState(initial);
  const over = order !== null && order.minutesRemaining === null;

  useEffect(() => {
    if (over) return;
    // The browser reconnects by itself if the connection drops.
    const events = new EventSource(`/api/orders/${id}/stream`);
    events.onmessage = (event) => setOrder(JSON.parse(event.data) as OrderView);
    return () => events.close();
  }, [id, over]);

  return [order, setOrder] as const;
}
