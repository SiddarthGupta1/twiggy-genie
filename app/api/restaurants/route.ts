import { searchRestaurants } from "@/lib/commerce/search";
import { withUser } from "@/lib/http/api";
import { filtersFromParams } from "@/lib/http/search-params";

export const GET = withUser(async ({ db, user, request }) =>
  searchRestaurants(db, user, filtersFromParams(Object.fromEntries(request.nextUrl.searchParams))),
);
