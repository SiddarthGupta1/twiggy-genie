import { updateProfile } from "@/lib/auth/accounts";
import { accountProfileInput } from "@/lib/auth/profile";
import { readBody, withUser } from "@/lib/http/api";

export const GET = withUser(async ({ user }) => user);

export const PUT = withUser(
  async ({ db, user, request }) =>
    updateProfile(db, user.userId, await readBody(request, accountProfileInput)),
  { sessionOnly: true },
);
