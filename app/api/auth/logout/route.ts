import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/session";

export function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(SESSION_COOKIE);
  return response;
}
