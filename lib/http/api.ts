import type { NextRequest } from "next/server";
import { z } from "zod";
import { authenticate } from "@/lib/auth/current-user";
import type { AuthedUser } from "@/lib/auth/tokens";
import { CommerceError } from "@/lib/commerce/errors";
import { getDb, type Db } from "@/lib/db/client";
import { TooManyRequests } from "./rate-limit";

export type ApiIssue = { field: string; message: string };
export type ApiError = { error: { code: string; message: string; issues?: ApiIssue[] } };

export function errorResponse(status: number, code: string, message: string, issues?: ApiIssue[]) {
  const body: ApiError = { error: { code, message, ...(issues && { issues }) } };
  return Response.json(body, { status });
}

export function toIssues(error: z.ZodError): ApiIssue[] {
  return error.issues.map((i) => ({ field: i.path.join(".") || "body", message: i.message }));
}

/** Turns known failures into JSON errors. Anything unexpected is logged and hidden. */
export async function respond(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof CommerceError) {
      return errorResponse(error.status, error.code, error.message);
    }
    if (error instanceof TooManyRequests) {
      const response = errorResponse(429, "RATE_LIMITED", error.message);
      response.headers.set("Retry-After", String(error.retryAfterSeconds));
      return response;
    }
    if (error instanceof z.ZodError) {
      const issues = toIssues(error);
      return errorResponse(400, "INVALID_INPUT", issues[0].message, issues);
    }
    console.error("Unhandled API error", error);
    return errorResponse(500, "INTERNAL", "Something went wrong. Please try again.");
  }
}

/** Parses a JSON body. A missing or broken body fails validation like any other bad input. */
export async function readBody<T extends z.ZodType>(request: Request, schema: T) {
  const body: unknown = await request.json().catch(() => undefined);
  return schema.parse(body);
}

type Context<P> = { db: Db; user: AuthedUser; request: NextRequest; params: P };

/**
 * A route that needs a signed-in user. The user always comes from the credentials.
 * With `sessionOnly`, a bearer token isn't enough: a connected assistant can order, but it
 * can't loosen the user's allergies or create more tokens.
 */
export function withUser<P = Record<never, never>>(
  handler: (context: Context<P>) => Promise<unknown>,
  { sessionOnly = false } = {},
) {
  return (request: NextRequest, route: { params: Promise<P> }) =>
    respond(async () => {
      if (sessionOnly && request.headers.has("authorization")) {
        return errorResponse(403, "SESSION_REQUIRED", "Log in on the website to do this.");
      }
      const db = getDb();
      const user = await authenticate(db, request);
      if (!user) return errorResponse(401, "UNAUTHENTICATED", "Log in to continue.");
      const result = await handler({ db, user, request, params: await route.params });
      return result instanceof Response ? result : Response.json(result);
    });
}
