/** Every way a request can be refused, with the HTTP status the REST API uses. */
const STATUS = {
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  NOT_DELIVERABLE: 409,
  RESTAURANT_CLOSED: 409,
  DIET_BLOCKED: 409,
  ALLERGEN_BLOCKED: 409,
  OTHER_RESTAURANT: 409,
  QUANTITY_LIMIT: 409,
  CART_EMPTY: 409,
  CART_CHANGED: 409,
  CONFIRMATION_INVALID: 409,
  CONFIRMATION_EXPIRED: 409,
  CONFIRMATION_USED: 409,
  ACKNOWLEDGEMENT_REQUIRED: 409,
  NOT_CANCELLABLE: 409,
  GROUP_CLOSED: 409,
  NOT_HOST: 403,
} as const;

export type ErrorCode = keyof typeof STATUS;

/** A refusal the caller can act on. The message says what to do next. */
export class CommerceError extends Error {
  readonly status: number;

  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "CommerceError";
    this.status = STATUS[code];
  }
}
