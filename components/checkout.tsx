"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { OrderPreview, OrderView } from "@/lib/commerce/orders";
import { rupees } from "@/lib/format";
import { api, asFailure, type ApiFailure } from "@/lib/http/client";
import { useCart } from "./cart-provider";

/** The server's messages for these are written for agents, so say it to a person instead. */
const MESSAGES: Record<string, string> = {
  CONFIRMATION_EXPIRED: "This review is more than 5 minutes old. Check the order again.",
  CART_CHANGED: "Something changed since you opened this. Check the order again.",
  CONFIRMATION_USED: "This order was already placed. You'll find it under Orders.",
};
const NEEDS_NEW_REVIEW = ["CONFIRMATION_EXPIRED", "CART_CHANGED"];

type Props = {
  onClose: () => void;
  /** Where to freeze the order. A group order has its own. */
  previewPath?: string;
};

/** Review, then confirm. Large or over-budget orders are asked about twice, by the server. */
export function Checkout({ onClose, previewPath = "/api/orders/preview" }: Props) {
  const router = useRouter();
  const { reload } = useCart();
  const dialog = useRef<HTMLDialogElement>(null);
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [askAgain, setAskAgain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ApiFailure | null>(null);

  const review = useCallback(async () => {
    setFailure(null);
    setAskAgain(false);
    try {
      setPreview(await api<OrderPreview>(previewPath, "POST", {}));
    } catch (error) {
      setFailure(asFailure(error));
    }
  }, [previewPath]);

  useEffect(() => {
    dialog.current?.showModal();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches when the dialog opens
    void review();
  }, [review]);

  async function place() {
    if (!preview) return;
    setBusy(true);
    setFailure(null);
    try {
      const order = await api<OrderView>("/api/orders", "POST", {
        confirmationId: preview.confirmationId,
        ...(askAgain && { acknowledgeTotal: preview.total }),
      });
      await reload();
      router.push(`/orders/${order.id}`);
    } catch (error) {
      const next = asFailure(error);
      if (next.code === "ACKNOWLEDGEMENT_REQUIRED") setAskAgain(true);
      else setFailure(next);
      setBusy(false);
    }
  }

  const limit = preview?.highValue ? "₹2,000" : `your ${rupees(preview?.budget ?? 0)} budget`;

  return (
    <dialog
      ref={dialog}
      aria-labelledby="checkout-title"
      onClose={onClose}
      className="bg-surface text-ink m-auto w-[min(28rem,calc(100vw-2rem))] rounded-xl p-5"
    >
      <h2 id="checkout-title" className="text-xl font-bold">
        {askAgain ? "Check the total" : "Review your order"}
      </h2>

      {!preview && !failure && <p className="text-muted mt-3 text-sm">Checking your order…</p>}

      {preview && !askAgain && (
        <>
          <p className="text-muted text-sm">{preview.restaurant.name}</p>
          <ul className="mt-4 grid gap-2 text-sm">
            {preview.items.map((item) => (
              <li key={item.dishId} className="flex justify-between gap-4">
                <span>
                  {item.quantity} × {item.name}
                </span>
                <span className="tabular-nums">{rupees(item.unitPrice * item.quantity)}</span>
              </li>
            ))}
          </ul>
          <dl className="border-line mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 border-t pt-4 text-sm">
            <dt className="font-semibold">Total</dt>
            <dd className="text-right font-semibold tabular-nums">{rupees(preview.total)}</dd>
            <dt className="text-muted">Arrives in about</dt>
            <dd className="text-right">{preview.etaMinutes} min</dd>
            <dt className="text-muted">Deliver to</dt>
            <dd className="text-right break-words">{preview.deliveryAddress}</dd>
          </dl>
        </>
      )}

      {preview && askAgain && (
        <p className="mt-3">
          The total is <strong>{rupees(preview.total)}</strong>, which is above {limit}. Do you
          still want to place it?
        </p>
      )}

      {failure && (
        <p role="alert" className="bg-chilli-soft text-chilli mt-4 rounded-lg p-3 text-sm">
          {MESSAGES[failure.code] ?? failure.message}
        </p>
      )}

      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <button type="button" className="btn btn-quiet" onClick={() => dialog.current?.close()}>
          Go back
        </button>
        {failure && NEEDS_NEW_REVIEW.includes(failure.code) ? (
          <button type="button" className="btn btn-primary" onClick={review}>
            Review again
          </button>
        ) : (
          <button
            type="button"
            className={`btn ${askAgain ? "btn-danger" : "btn-primary"}`}
            disabled={!preview || busy}
            onClick={place}
          >
            {busy
              ? "Placing…"
              : askAgain
                ? `Yes, order for ${rupees(preview?.total ?? 0)}`
                : "Place order"}
          </button>
        )}
      </div>
    </dialog>
  );
}
