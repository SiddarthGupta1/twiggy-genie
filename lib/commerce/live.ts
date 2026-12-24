import { setTimeout as sleep } from "node:timers/promises";
import type { AuthedUser } from "@/lib/auth/tokens";
import type { Db } from "@/lib/db/client";
import { trackOrder, type OrderView } from "./orders";

const CHECK_MS = 5_000;

/** Yields the order now, then again whenever its status or minutes left change, until it's over. */
export async function* watchOrder(
  db: Db,
  user: AuthedUser,
  orderId: string,
  signal: AbortSignal,
  checkMs = CHECK_MS,
): AsyncGenerator<OrderView> {
  let last: OrderView | undefined;
  while (!signal.aborted) {
    const order = await trackOrder(db, user, orderId);
    if (order.status !== last?.status || order.minutesRemaining !== last.minutesRemaining) {
      yield order;
      last = order;
    }
    if (order.minutesRemaining === null) return;
    await sleep(checkMs, undefined, { signal }).catch(() => undefined);
  }
}
