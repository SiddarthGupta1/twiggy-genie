import type { SearchFilters } from "@/lib/commerce/search";

type Params = Record<string, string | string[] | undefined>;

/** Reads search filters from a query string. Blank fields count as not set. */
export function filtersFromParams(params: Params): SearchFilters {
  const text = (key: string) => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
  };
  const number = (key: string) => {
    const value = text(key);
    return value === undefined ? undefined : Number(value);
  };
  return {
    query: text("query"),
    cuisine: text("cuisine"),
    vegOnly: text("vegOnly") === "true" || undefined,
    maxPrice: number("maxPrice"),
    minRating: number("minRating"),
    maxEtaMinutes: number("maxEtaMinutes"),
    minSpice: number("minSpice"),
    maxSpice: number("maxSpice"),
    avoidAllergens: text("avoidAllergens")?.split(","),
    limit: number("limit"),
  };
}
