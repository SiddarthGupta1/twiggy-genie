import { jwtVerify, SignJWT } from "jose";

export const SESSION_COOKIE = "twiggy_session";
const SESSION_DAYS = 7;
const MIN_SECRET_LENGTH = 32;

function secret(): Uint8Array {
  const value = process.env.SESSION_SECRET ?? "";
  if (value.length < MIN_SECRET_LENGTH) {
    throw new Error(`SESSION_SECRET must be at least ${MIN_SECRET_LENGTH} characters.`);
  }
  return new TextEncoder().encode(value);
}

export function createSession(userId: string): Promise<string> {
  return new SignJWT()
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(secret());
}

/** The user id in a valid session, or null. */
export async function readSession(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  const key = secret();
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"] });
    return payload.sub ?? null;
  } catch {
    return null;
  }
}

export const sessionCookie = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_DAYS * 24 * 60 * 60,
} as const;
