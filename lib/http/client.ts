import type { ApiError, ApiIssue } from "./api";

/** A failed API call, with the server's code and message. */
export class ApiFailure extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly issues: ApiIssue[] = [],
  ) {
    super(message);
  }
}

/** Calls our own API from the browser. */
export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      ...(body !== undefined && {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    });
  } catch {
    throw new ApiFailure("OFFLINE", "Couldn't reach Twiggy. Check your connection and try again.");
  }
  const data: unknown = await response.json().catch(() => null);
  if (response.ok) return data as T;
  const error = (data as ApiError | null)?.error;
  throw new ApiFailure(
    error?.code ?? "INTERNAL",
    error?.message ?? "Something went wrong. Please try again.",
    error?.issues,
  );
}

export function asFailure(error: unknown): ApiFailure {
  return error instanceof ApiFailure
    ? error
    : new ApiFailure("INTERNAL", "Something went wrong. Please try again.");
}

/**
 * A full page load, for logging in and out. It drops every cached page and cart, so nothing
 * from one account can show up in the next.
 */
export function reloadInto(path: string) {
  window.location.assign(path);
}
