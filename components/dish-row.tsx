"use client";

import type { ReactNode } from "react";
import { allergenLabel, rupees } from "@/lib/format";
import type { Dish } from "@/lib/commerce/catalogue";
import { useCart } from "./cart-provider";
import { Rating, SpiceLevel, VegMark } from "./marks";

type Props = {
  dish: Pick<Dish, "id" | "name" | "vegType" | "spiceLevel" | "allergens" | "price" | "rating">;
  etaMinutes: number | null;
  /** Why this dish can't be added, in a few words. */
  blocked?: string;
  /** Hides the button when the whole restaurant can't take orders. */
  orderable?: boolean;
  /** Replaces the button that adds to the user's own cart. */
  action?: ReactNode;
};

export function DishRow({ dish, etaMinutes, blocked, orderable = true, action }: Props) {
  const { cart, busy, add } = useCart();
  const inCart = cart.items.find((item) => item.dishId === dish.id)?.quantity ?? 0;

  return (
    <li className="flex items-start justify-between gap-4 py-3">
      <div className={`min-w-0 ${blocked ? "opacity-70" : ""}`}>
        <p className="flex items-start gap-2 font-medium">
          <span className="mt-1">
            <VegMark type={dish.vegType} />
          </span>
          <span className={blocked ? "decoration-chilli line-through" : ""}>{dish.name}</span>
        </p>
        <p className="text-muted mt-1 flex flex-wrap gap-x-3 gap-y-1 pl-6 text-sm">
          <span className="text-ink font-semibold tabular-nums">{rupees(dish.price)}</span>
          <Rating value={dish.rating} />
          <SpiceLevel level={dish.spiceLevel} />
          {etaMinutes !== null && <span>{etaMinutes} min</span>}
        </p>
        {dish.allergens.length > 0 && (
          <p className="text-muted mt-1 pl-6 text-sm">
            Contains {dish.allergens.map(allergenLabel).join(", ").toLowerCase()}
          </p>
        )}
      </div>
      {blocked ? (
        <span className="text-chilli max-w-32 shrink-0 text-right text-sm font-medium">
          {blocked}
        </span>
      ) : action !== undefined ? (
        action
      ) : (
        orderable && (
          <button
            type="button"
            className="btn btn-quiet shrink-0"
            aria-label={`Add ${dish.name}, ${rupees(dish.price)}`}
            disabled={busy}
            onClick={() => add(dish.id)}
          >
            {inCart > 0 ? `Add (${inCart})` : "Add"}
          </button>
        )
      )}
    </li>
  );
}
