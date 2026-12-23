import { z } from "zod";
import { CommerceError, type ErrorCode } from "@/lib/commerce/errors";

const snakeCase = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

/** Our camelCase objects as the snake_case JSON that MCP clients see. */
export function toWire(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(toWire);
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [snakeCase(k), toWire(v)]));
  }
  return value;
}

/**
 * Tool arguments, forgiving about how clients write them: `dishId` works for `dish_id`, and
 * null means "not given", which is how some models fill in optional fields.
 */
export function toolInput<T extends z.ZodRawShape>(shape: T) {
  return z.preprocess((args) => {
    if (typeof args !== "object" || args === null) return args ?? {};
    const given = Object.entries(args).filter(([, value]) => value !== null);
    return Object.fromEntries(given.map(([key, value]) => [snakeCase(key), value]));
  }, z.object(shape));
}

/** What to do about a refusal, in terms of the tools. The message itself says what happened. */
const NEXT_STEP: Partial<Record<ErrorCode, string>> = {
  OTHER_RESTAURANT:
    "Ask the user which restaurant they want. To switch, call add_to_cart again with replace_cart set to true.",
  DIET_BLOCKED: "Tell the user why, then offer a dish that search_restaurants returns.",
  ALLERGEN_BLOCKED: "Tell the user why, then offer a dish that search_restaurants returns.",
  CONFIRMATION_INVALID: "Call preview_order, show the result to the user and wait for their yes.",
  CONFIRMATION_EXPIRED: "Call preview_order, show the result to the user and wait for their yes.",
  CART_CHANGED: "Call preview_order, show the result to the user and wait for their yes.",
  CONFIRMATION_USED: "Call track_order without an order_id to see the order it placed.",
  ACKNOWLEDGEMENT_REQUIRED:
    "Tell the user the total and ask again. Only after a new yes, call place_order with the same confirmation_id and acknowledge_total set to that total.",
};

/** A failure the model can read. Anything unexpected is logged here and hidden from the client. */
export function toToolError(error: unknown) {
  let code: string = "INTERNAL";
  let message = "Something went wrong at Twiggy. Try again.";
  let nextStep: string | undefined;
  if (error instanceof CommerceError) {
    ({ code, message } = error);
    nextStep = NEXT_STEP[error.code];
  } else {
    console.error("Unhandled MCP tool error", error);
  }
  return { error: { code, message, ...(nextStep && { next_step: nextStep }) } };
}
