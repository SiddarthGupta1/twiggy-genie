import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CartPanel } from "@/components/cart-panel";
import { DishRow } from "@/components/dish-row";
import { Rating } from "@/components/marks";
import { requirePageUser } from "@/lib/auth/current-user";
import type { AuthedUser } from "@/lib/auth/tokens";
import { CommerceError } from "@/lib/commerce/errors";
import { getMenu, type Menu } from "@/lib/commerce/menu";
import { getDb } from "@/lib/db/client";
import { allergenLabel, DIET_LABELS } from "@/lib/format";
import { allergenConflicts } from "@/lib/guardrails/allergens";

export const metadata: Metadata = { title: "Menu" };

async function loadMenu(user: AuthedUser, id: string): Promise<Menu> {
  try {
    return await getMenu(getDb(), user, id);
  } catch (error) {
    if (error instanceof CommerceError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
}

function blockedLabel(user: AuthedUser, dish: Menu["dishes"][number]): string | undefined {
  if (!dish.blocked) return undefined;
  if (dish.blocked.code === "DIET_BLOCKED") return `Not ${DIET_LABELS[user.diet].toLowerCase()}`;
  const conflicts = allergenConflicts(dish.allergens, user.allergens);
  return `Contains ${conflicts.map(allergenLabel).join(", ").toLowerCase()}`;
}

export default async function MenuPage({ params }: PageProps<"/restaurants/[id]">) {
  const { profile } = await requirePageUser();
  const { restaurant, unavailable, dishes } = await loadMenu(profile, (await params).id);
  const safe = dishes.filter((d) => !d.blocked);
  const unsafe = dishes.filter((d) => d.blocked);

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div>
        <Link href="/restaurants" className="link text-sm">
          All restaurants
        </Link>
        <h1 className="mt-2 text-3xl font-bold">{restaurant.name}</h1>
        <p className="text-muted mt-1 flex flex-wrap gap-x-3">
          <Rating value={restaurant.rating} />
          <span>{restaurant.cuisine}</span>
          <span>Open {restaurant.openHours}</span>
        </p>
        {restaurant.description && <p className="mt-2">{restaurant.description}</p>}
        {unavailable && (
          <p role="alert" className="bg-chilli-soft text-chilli mt-4 rounded-lg p-3 text-sm">
            {unavailable}
          </p>
        )}

        <h2 className="mt-8 text-xl font-bold">
          {safe.length > 0
            ? "Suits your diet and allergies"
            : "Nothing here suits your diet and allergies"}
        </h2>
        <ul className="divide-line mt-2 divide-y">
          {safe.map((dish) => (
            <DishRow
              key={dish.id}
              dish={dish}
              etaMinutes={dish.etaMinutes}
              orderable={!unavailable}
            />
          ))}
        </ul>
        {unsafe.length > 0 && (
          <>
            <h2 className="mt-8 text-xl font-bold">Not for you</h2>
            <ul className="divide-line mt-2 divide-y">
              {unsafe.map((dish) => (
                <DishRow
                  key={dish.id}
                  dish={dish}
                  etaMinutes={null}
                  blocked={blockedLabel(profile, dish)}
                />
              ))}
            </ul>
          </>
        )}
      </div>
      <aside className="lg:sticky lg:top-6">
        <CartPanel />
      </aside>
    </div>
  );
}
