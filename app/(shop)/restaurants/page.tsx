import type { Metadata } from "next";
import Link from "next/link";
import { CartPanel } from "@/components/cart-panel";
import { DishRow } from "@/components/dish-row";
import { Rating } from "@/components/marks";
import { requirePageUser } from "@/lib/auth/current-user";
import { CUISINES } from "@/lib/commerce/catalogue";
import { searchFilters, searchRestaurants, type SearchFilters } from "@/lib/commerce/search";
import { getDb } from "@/lib/db/client";
import { allergenLabel, DIET_LABELS } from "@/lib/format";
import { filtersFromParams } from "@/lib/http/search-params";

export const metadata: Metadata = { title: "Restaurants" };

export default async function RestaurantsPage({ searchParams }: PageProps<"/restaurants">) {
  const { profile } = await requirePageUser();
  // A hand-edited URL with a bad filter shows everything instead of an error.
  const parsed = searchFilters.safeParse({
    ...filtersFromParams(await searchParams),
    avoidAllergens: undefined,
    limit: 20,
  });
  const filters: SearchFilters = parsed.success ? parsed.data : { limit: 20 };
  const search = await searchRestaurants(getDb(), profile, filters);

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div>
        <h1 className="text-3xl font-bold">Restaurants in {profile.city}</h1>
        <p className="text-muted mt-2">
          Showing {DIET_LABELS[profile.diet].toLowerCase()} food
          {profile.allergens.length > 0 &&
            ` without ${profile.allergens.map(allergenLabel).join(", ").toLowerCase()}`}
          .{" "}
          <Link href="/profile" className="link">
            Change
          </Link>
        </p>
        <FilterForm filters={filters} />
        {search.results.length === 0 ? (
          <div className="card mt-6 p-6">
            <p>{search.message}</p>
            {search.didYouMean.length > 0 && (
              <p className="mt-3">
                Did you mean{" "}
                {search.didYouMean.map((r, i) => (
                  <span key={r.id}>
                    {i > 0 && ", "}
                    <Link href={`/restaurants/${r.id}`} className="link">
                      {r.name}
                    </Link>
                  </span>
                ))}
                ?
              </p>
            )}
            <p className="mt-3">
              <Link href="/restaurants" className="link">
                Clear all filters
              </Link>
            </p>
          </div>
        ) : (
          <ul className="mt-6 grid gap-4">
            {search.results.map(({ restaurant, dishes, etaMinutes, distanceKm, matchCount }) => (
              <li key={restaurant.id} className="card p-4 sm:p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h2 className="text-xl font-bold">
                    <Link href={`/restaurants/${restaurant.id}`} className="hover:underline">
                      {restaurant.name}
                    </Link>
                  </h2>
                  <p className="text-muted flex flex-wrap gap-x-3 text-sm">
                    <Rating value={restaurant.rating} />
                    <span>from {etaMinutes} min</span>
                    <span>{distanceKm} km</span>
                  </p>
                </div>
                <p className="text-muted text-sm">{restaurant.cuisine}</p>
                <ul className="divide-line mt-2 divide-y">
                  {dishes.slice(0, 3).map((dish) => (
                    <DishRow key={dish.id} dish={dish} etaMinutes={dish.etaMinutes} />
                  ))}
                </ul>
                <Link
                  href={`/restaurants/${restaurant.id}`}
                  className="link mt-2 inline-block text-sm"
                >
                  See the full menu ({matchCount} {matchCount === 1 ? "dish suits" : "dishes suit"}{" "}
                  you)
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
      <aside className="lg:sticky lg:top-6">
        <CartPanel />
      </aside>
    </div>
  );
}

function FilterForm({ filters }: { filters: SearchFilters }) {
  return (
    <form
      // Remount when the URL changes so "Clear all filters" also resets the fields.
      key={JSON.stringify(filters)}
      role="search"
      className="card mt-5 grid grid-cols-2 gap-3 p-4 sm:grid-cols-4"
    >
      <div className="col-span-2">
        <label className="label" htmlFor="query">
          Dish or restaurant
        </label>
        <input
          id="query"
          name="query"
          type="search"
          maxLength={100}
          className="input"
          defaultValue={filters.query}
        />
      </div>
      <Select
        name="cuisine"
        label="Cuisine"
        value={filters.cuisine}
        options={CUISINES.map((c) => [c, c])}
      />
      <Select
        name="maxPrice"
        label="Price"
        value={filters.maxPrice}
        options={[150, 200, 300, 400, 500].map((n) => [n, `Up to ₹${n}`])}
      />
      <Select
        name="maxEtaMinutes"
        label="Arrives in"
        value={filters.maxEtaMinutes}
        options={[30, 40, 50].map((n) => [n, `${n} min or less`])}
      />
      <Select
        name="minRating"
        label="Restaurant rating"
        value={filters.minRating}
        options={[3.5, 4, 4.5].map((n) => [n, `${n} and up`])}
      />
      <Select
        name="minSpice"
        label="At least this spicy"
        value={filters.minSpice}
        options={[1, 2, 3, 4, 5].map((n) => [n, `${n} of 5`])}
      />
      <Select
        name="maxSpice"
        label="At most this spicy"
        value={filters.maxSpice}
        options={[0, 1, 2, 3, 4].map((n) => [n, n === 0 ? "Not spicy" : `${n} of 5`])}
      />
      <button
        type="submit"
        className="btn btn-primary col-span-2 sm:col-span-4 sm:justify-self-start"
      >
        Search
      </button>
    </form>
  );
}

function Select(props: {
  name: string;
  label: string;
  value: string | number | undefined;
  options: (readonly [string | number, string])[];
}) {
  return (
    <div>
      <label className="label" htmlFor={props.name}>
        {props.label}
      </label>
      <select id={props.name} name={props.name} className="input" defaultValue={props.value ?? ""}>
        <option value="">Any</option>
        {props.options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}
