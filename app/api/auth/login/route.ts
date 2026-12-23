import { NextResponse } from "next/server";
import { checkLogin, loginInput } from "@/lib/auth/accounts";
import { createSession, SESSION_COOKIE, sessionCookie } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { errorResponse, readBody, respond } from "@/lib/http/api";

export function POST(request: Request) {
  return respond(async () => {
    const userId = await checkLogin(getDb(), await readBody(request, loginInput));
    if (!userId) return errorResponse(401, "BAD_LOGIN", "That email or password is wrong.");
    const response = NextResponse.json({ ok: true });
    response.cookies.set(SESSION_COOKIE, await createSession(userId), sessionCookie);
    return response;
  });
}
