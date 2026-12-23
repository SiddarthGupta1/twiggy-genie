import { getMenu } from "@/lib/commerce/menu";
import { withUser } from "@/lib/http/api";

export const GET = withUser<{ id: string }>(async ({ db, user, params }) =>
  getMenu(db, user, params.id),
);
