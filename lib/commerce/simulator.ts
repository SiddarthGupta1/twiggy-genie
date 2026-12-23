import type { OrderStatus } from "@/lib/db/schema";

const ACCEPTED_AFTER_MINUTES = 1;
const PREPARING_AFTER_MINUTES = 2;

export type OrderEvent = { status: OrderStatus; at: Date };
export type OrderClock = {
  placedAt: Date;
  cancelledAt: Date | null;
  prepMinutes: number;
  etaMinutes: number;
};

/** How many times faster than real life orders move. Set SIM_SPEED for demos. */
export function simSpeed(): number {
  const speed = Number(process.env.SIM_SPEED ?? 1);
  return speed > 0 ? speed : 1;
}

/**
 * When each stage happens. Stages are a pure function of the order, so there is no background
 * worker to keep alive: whoever reads the order works out where it is.
 */
export function orderSchedule(order: OrderClock, speed = simSpeed()): OrderEvent[] {
  const at = (minutes: number) => new Date(order.placedAt.getTime() + (minutes * 60_000) / speed);
  return [
    { status: "PLACED", at: order.placedAt },
    { status: "ACCEPTED", at: at(ACCEPTED_AFTER_MINUTES) },
    { status: "PREPARING", at: at(PREPARING_AFTER_MINUTES) },
    { status: "OUT_FOR_DELIVERY", at: at(PREPARING_AFTER_MINUTES + order.prepMinutes) },
    { status: "DELIVERED", at: at(order.etaMinutes) },
  ];
}

/** Stages the order has reached by `now`, ending with CANCELLED if it was cancelled. */
export function eventsUntil(order: OrderClock, now: Date, speed = simSpeed()): OrderEvent[] {
  const stop = order.cancelledAt ?? now;
  const reached = orderSchedule(order, speed).filter((e) => e.at <= stop);
  if (order.cancelledAt) reached.push({ status: "CANCELLED", at: order.cancelledAt });
  return reached;
}
