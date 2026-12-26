import { NextResponse } from "next/server";
import { checkLogin, loginInput } from "@/lib/auth/accounts";
import { createSession, SESSION_COOKIE, sessionCookie } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { errorResponse, readBody, respond } from "@/lib/http/api";
import { callerOf, clearTries, limitTries } from "@/lib/http/rate-limit";

export function POST(request: Request) {
  return respond(async () => {
    const db = getDb();
    const input = await readBody(request, loginInput);
    // Per person and account, so nobody can lock someone else out by guessing wrong.
    const who = `${callerOf(request)} ${input.email}`;
    await limitTries(db, "login", who);
    const userId = await checkLogin(db, input);
    if (!userId) return errorResponse(401, "BAD_LOGIN", "That email or password is wrong.");
    await clearTries(db, "login", who);
    const response = NextResponse.json({ ok: true });
    response.cookies.set(SESSION_COOKIE, await createSession(userId), sessionCookie);
    return response;
  });
}
