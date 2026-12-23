"use client";

import { useState } from "react";
import { allergenLabel, rupees } from "@/lib/format";
import { useCart } from "./cart-provider";
import { Checkout } from "./checkout";
import { VegMark } from "./marks";

export function CartPanel() {
  const { cart, busy, problem, setQuantity, clear, startOverWith } = useCart();
  const [reviewing, setReviewing] = useState(false);
  const { replaceWith } = problem ?? {};

  return (
    <section aria-label="Cart" className="card p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-bold">Your cart</h2>
        {(cart.items.length > 0 || cart.avoidAllergens.length > 0) && (
          <button type="button" className="link text-sm" disabled={busy} onClick={clear}>
            Clear
          </button>
        )}
      </div>
      {cart.restaurant && <p className="text-muted text-sm">From {cart.restaurant.name}</p>}
      {cart.avoidAllergens.length > 0 && (
        <p className="text-muted text-sm">
          Also avoiding {cart.avoidAllergens.map(allergenLabel).join(", ").toLowerCase()} until you
          order or clear the cart.
        </p>
      )}

      {problem && (
        <div role="alert" className="bg-chilli-soft text-chilli mt-3 rounded-lg p-3 text-sm">
          <p>{problem.message}</p>
          {replaceWith && (
            <button
              type="button"
              className="mt-2 font-semibold underline underline-offset-4"
              onClick={() => startOverWith(replaceWith)}
            >
              Clear the cart and add this dish
            </button>
          )}
        </div>
      )}

      {cart.items.length === 0 ? (
        <p className="text-muted mt-3 text-sm">Nothing here yet. Add a dish to start an order.</p>
      ) : (
        <>
          <ul className="divide-line mt-3 divide-y">
            {cart.items.map((item) => (
              <li key={item.dishId} className="grid gap-2 py-3">
                <div className="flex items-start justify-between gap-3 text-sm">
                  <span className="flex min-w-0 items-start gap-2">
                    <span className="mt-0.5">
                      <VegMark type={item.vegType} />
                    </span>
                    <span className="font-medium">{item.name}</span>
                  </span>
                  <span className="tabular-nums">{rupees(item.lineTotal)}</span>
                </div>
                <div className="flex items-center gap-1 pl-6">
                  <QuantityButton
                    label={item.quantity === 1 ? `Remove ${item.name}` : `One less ${item.name}`}
                    symbol="−"
                    disabled={busy}
                    onClick={() => setQuantity(item.dishId, item.quantity - 1)}
                  />
                  <span className="w-8 text-center text-sm font-semibold tabular-nums">
                    {item.quantity}
                  </span>
                  <QuantityButton
                    label={`One more ${item.name}`}
                    symbol="+"
                    disabled={busy}
                    onClick={() => setQuantity(item.dishId, item.quantity + 1)}
                  />
                </div>
              </li>
            ))}
          </ul>

          <dl className="border-line grid grid-cols-[1fr_auto] gap-y-1 border-t pt-3 text-sm">
            <dt className="font-semibold">Total</dt>
            <dd className="text-right font-semibold tabular-nums">{rupees(cart.total)}</dd>
            {cart.etaMinutes !== null && (
              <>
                <dt className="text-muted">Arrives in about</dt>
                <dd className="text-muted text-right">{cart.etaMinutes} min</dd>
              </>
            )}
          </dl>
          {cart.overBudget && cart.budget !== null && (
            <p className="text-chilli mt-2 text-sm">
              {rupees(cart.total - cart.budget)} over your {rupees(cart.budget)} budget.
            </p>
          )}
          {cart.problem && (
            <p role="alert" className="text-chilli mt-2 text-sm">
              {cart.problem}
            </p>
          )}
          <button
            type="button"
            className="btn btn-primary mt-4 w-full"
            disabled={busy || cart.problem !== null}
            onClick={() => setReviewing(true)}
          >
            Review order
          </button>
        </>
      )}
      {reviewing && <Checkout onClose={() => setReviewing(false)} />}
    </section>
  );
}

function QuantityButton(props: {
  label: string;
  symbol: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
      className="border-line hover:border-leaf grid size-8 cursor-pointer place-items-center rounded-md border font-semibold disabled:opacity-55"
    >
      {props.symbol}
    </button>
  );
}
