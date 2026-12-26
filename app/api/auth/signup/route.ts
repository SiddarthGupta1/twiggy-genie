import { NextResponse } from "next/server";
import { createAccount, signupInput } from "@/lib/auth/accounts";
import { createSession, SESSION_COOKIE, sessionCookie } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { errorResponse, readBody, respond } from "@/lib/http/api";
import { callerOf, limitTries } from "@/lib/http/rate-limit";

export function POST(request: Request) {
  return respond(async () => {
    const db = getDb();
    const input = await readBody(request, signupInput);
    await limitTries(db, "signup", callerOf(request));
    const userId = await createAccount(db, input);
    if (!userId) {
      const message = "An account with this email already exists. Log in instead.";
      return errorResponse(409, "EMAIL_TAKEN", message, [{ field: "email", message }]);
    }
    const response = NextResponse.json({ ok: true }, { status: 201 });
    response.cookies.set(SESSION_COOKIE, await createSession(userId), sessionCookie);
    return response;
  });
}
