import { watchOrder } from "@/lib/commerce/live";
import { trackOrder } from "@/lib/commerce/orders";
import { withUser } from "@/lib/http/api";

export const maxDuration = 300;
/** Ends a little before the platform would cut it off. The browser reconnects by itself. */
const STREAM_MS = 280_000;

/** Pushes order updates to the browser as server-sent events. */
export const GET = withUser<{ id: string }>(async ({ db, user, request, params }) => {
  await trackOrder(db, user, params.id); // An unknown order is a normal 404, not a broken stream.
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(STREAM_MS)]);
  const updates = watchOrder(db, user, params.id, signal);
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async pull(controller) {
      const { value, done } = await updates.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(`data: ${JSON.stringify(value)}\n\n`));
    },
    async cancel() {
      await updates.return(undefined);
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform" },
  });
});
