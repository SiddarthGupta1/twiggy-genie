"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { GroupView } from "@/lib/commerce/groups";
import type { Menu } from "@/lib/commerce/menu";
import { rupees, STATUS_LABELS } from "@/lib/format";
import { api, asFailure } from "@/lib/http/client";
import { Checkout } from "./checkout";
import { DishRow } from "./dish-row";

const REFRESH_MS = 4000;

type Props = {
  initial: GroupView;
  /** The menu as this person sees it, with a reason beside each dish they can't have. */
  menu: (Menu["dishes"][number] & { why?: string })[];
};

/** One order, many people. Each picks their own dishes, and the host places it. */
export function GroupOrder({ initial, menu }: Props) {
  const [group, setGroup] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [copied, setCopied] = useState(false);
  const { code, order } = group;
  const over = order !== null && order.minutesRemaining === null;

  // Other people change this order too. A missed refresh is harmless: the next one catches up.
  useEffect(() => {
    if (over) return;
    const timer = setInterval(() => {
      api<GroupView>(`/api/groups/${code}`).then(setGroup, () => undefined);
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [code, over]);

  const mine = new Map(
    group.people.find((p) => p.isYou)?.items.map((item) => [item.dishId, item.quantity]),
  );

  async function choose(dishId: string, quantity: number) {
    setBusy(true);
    setMessage("");
    try {
      setGroup(await api<GroupView>(`/api/groups/${code}/items`, "PUT", { dishId, quantity }));
    } catch (error) {
      setMessage(asFailure(error).message);
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
    } catch {
      setMessage("Couldn't copy the link. Copy it from the address bar.");
    }
  }

  const safe = menu.filter((dish) => !dish.why);
  const unsafe = menu.filter((dish) => dish.why);

  return (
    <div className="grid items-start gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="lg:col-span-2">
        <h1 className="text-3xl font-bold">
          {group.isHost ? "Your group order" : `${group.hostName}'s group order`}
        </h1>
        <p className="text-muted mt-1">
          From {group.restaurant.name}. You only see dishes that suit your own diet and allergies,
          and so does everyone else.
        </p>
      </div>
      <div className="order-2 lg:order-1">
        <ul className="divide-line divide-y">
          {safe.map((dish) => (
            <DishRow
              key={dish.id}
              dish={dish}
              etaMinutes={null}
              action={
                order ? null : (
                  <Amount
                    name={dish.name}
                    quantity={mine.get(dish.id) ?? 0}
                    disabled={busy}
                    onChange={(quantity) => choose(dish.id, quantity)}
                  />
                )
              }
            />
          ))}
        </ul>
        {unsafe.length > 0 && (
          <details className="mt-6">
            <summary className="link cursor-pointer">Not for you ({unsafe.length})</summary>
            <ul className="divide-line mt-2 divide-y">
              {unsafe.map((dish) => (
                <DishRow key={dish.id} dish={dish} etaMinutes={null} blocked={dish.why} />
              ))}
            </ul>
          </details>
        )}
      </div>

      <aside className="order-1 grid gap-4 lg:sticky lg:top-6 lg:order-2">
        {order ? (
          <section aria-label="Order status" className="card border-leaf p-4 text-sm">
            <p role="status" className="text-base font-bold">
              {STATUS_LABELS[order.status]}
            </p>
            {order.minutesRemaining !== null && (
              <p className="text-muted mt-1">Arriving in about {order.minutesRemaining} min</p>
            )}
            {order.id && (
              <Link href={`/orders/${order.id}`} className="link mt-2 inline-block">
                See the order
              </Link>
            )}
          </section>
        ) : (
          <section aria-label="Invite people" className="card p-4">
            <h2 className="text-lg font-bold">Invite people</h2>
            <p className="text-muted mt-1 text-sm">
              Anyone with the link and a Twiggy account can add their own dishes.
            </p>
            <button type="button" className="btn btn-quiet mt-3 w-full" onClick={copyLink}>
              {copied ? "Link copied" : "Copy the link"}
            </button>
          </section>
        )}

        <section aria-label="Who is having what" className="card p-4">
          <h2 className="text-lg font-bold">Who&apos;s having what</h2>
          {group.people.length === 0 && (
            <p className="text-muted mt-1 text-sm">Nobody has chosen a dish yet.</p>
          )}
          <ul className="divide-line divide-y">
            {group.people.map((person, i) => (
              <li key={i} className="py-3 text-sm">
                <p className="font-semibold">{person.isYou ? "You" : person.name}</p>
                <ul className="mt-1 grid gap-1">
                  {person.items.map((item) => (
                    <li key={item.dishId} className="flex justify-between gap-3">
                      <span>
                        {item.quantity} × {item.name}
                      </span>
                      <span className="tabular-nums">{rupees(item.lineTotal)}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
          {group.total > 0 && (
            <p className="border-line flex justify-between border-t pt-3 text-sm font-semibold">
              <span>Total</span>
              <span className="tabular-nums">{rupees(group.total)}</span>
            </p>
          )}
          {message && (
            <p role="alert" className="text-chilli mt-3 text-sm">
              {message}
            </p>
          )}
          {!order &&
            (group.isHost ? (
              <button
                type="button"
                className="btn btn-primary mt-4 w-full"
                disabled={busy || group.total === 0}
                onClick={() => setReviewing(true)}
              >
                Review order
              </button>
            ) : (
              <p className="text-muted mt-3 text-sm">
                {group.hostName} will place the order when everyone is ready.
              </p>
            ))}
        </section>
      </aside>
      {reviewing && (
        <Checkout previewPath={`/api/groups/${code}/preview`} onClose={() => setReviewing(false)} />
      )}
    </div>
  );
}

function Amount(props: {
  name: string;
  quantity: number;
  disabled: boolean;
  onChange: (quantity: number) => void;
}) {
  const { name, quantity, disabled, onChange } = props;
  if (quantity === 0) {
    return (
      <button
        type="button"
        className="btn btn-quiet shrink-0"
        aria-label={`Add ${name}`}
        disabled={disabled}
        onClick={() => onChange(1)}
      >
        Add
      </button>
    );
  }
  const step =
    "border-line hover:border-leaf grid size-9 cursor-pointer place-items-center rounded-md border font-semibold disabled:opacity-55";
  return (
    <span className="flex shrink-0 items-center gap-1">
      <button
        type="button"
        className={step}
        aria-label={quantity === 1 ? `Remove ${name}` : `One less ${name}`}
        disabled={disabled}
        onClick={() => onChange(quantity - 1)}
      >
        −
      </button>
      <span className="w-7 text-center text-sm font-semibold tabular-nums">{quantity}</span>
      <button
        type="button"
        className={step}
        aria-label={`One more ${name}`}
        disabled={disabled}
        onClick={() => onChange(quantity + 1)}
      >
        +
      </button>
    </span>
  );
}
