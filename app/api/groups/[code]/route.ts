import { getGroup } from "@/lib/commerce/groups";
import { withUser } from "@/lib/http/api";

export const GET = withUser<{ code: string }>(({ db, user, params }) =>
  getGroup(db, user, params.code),
);
