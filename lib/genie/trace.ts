import { rupees, STATUS_LABELS } from "@/lib/format";
import type {
  cartOutput,
  menuOutput,
  orderOutput,
  previewOutput,
  searchOutput,
} from "@/lib/mcp/schemas";
import type { z } from "zod";

export type Preview = z.output<typeof previewOutput>;
export type Order = z.output<typeof orderOutput>;
export type ToolFailure = { code: string; message: string };

/** A tool call as the chat shows it. `result` and `failure` stay empty while it runs. */
export type Step = { title: string; result?: string; failure?: ToolFailure };

type Input = Record<string, unknown>;

/** The server writes these for the model, so say them to a person instead. */
const FAILURES: Record<string, string> = {
  ACKNOWLEDGEMENT_REQUIRED: "Not yet. An order this large needs a second yes from you.",
  CONFIRMATION_EXPIRED: "The preview was more than 5 minutes old.",
  CONFIRMATION_INVALID: "It needs a preview first.",
  CART_CHANGED: "The cart changed after the preview.",
};

/** Splits an MCP result into its data, or the reason the tool refused. */
export function readResult(output: unknown): { data?: unknown; failure?: ToolFailure } {
  if (typeof output !== "object" || output === null) return { data: output };
  if ("isError" in output && output.isError) {
    const [part] = (output as unknown as { content: { text?: string }[] }).content;
    try {
      return { failure: JSON.parse(part?.text ?? "").error };
    } catch {
      return { failure: { code: "INVALID_INPUT", message: part?.text ?? "The tool failed." } };
    }
  }
  return { data: "structuredContent" in output ? output.structuredContent : output };
}

const list = (value: unknown) => (Array.isArray(value) ? value.join(", ") : "");

function searchTitle(input: Input): string {
  const spicy = Number(input.min_spice) >= 3 && "spicy";
  const mild = input.max_spice !== undefined && Number(input.max_spice) <= 2 && "mild";
  const what = [
    spicy || mild,
    input.veg_only && "vegetarian",
    input.query ?? input.cuisine ?? "food",
  ];
  return [
    `Search for ${what.filter(Boolean).join(" ")}`,
    input.max_price && `up to ${rupees(Number(input.max_price))}`,
    input.max_eta_minutes && `within ${input.max_eta_minutes} min`,
    list(input.avoid_allergens) && `without ${list(input.avoid_allergens)}`,
  ]
    .filter(Boolean)
    .join(", ");
}

const cartSummary = (cart: z.output<typeof cartOutput>) =>
  cart.items.length === 0
    ? "Empty"
    : `${cart.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}, ${rupees(cart.total)}`;

const orderSummary = (order: Order) => STATUS_LABELS[order.status];

/** How each tool reads in the chat. A tool that isn't listed shows its own name. */
const TOOLS: Record<string, { title: (input: Input) => string; result: (data: never) => string }> =
  {
    search_restaurants: {
      title: searchTitle,
      result: (d: z.output<typeof searchOutput>) => d.message,
    },
    get_menu: {
      title: () => "Read the menu",
      result: (d: z.output<typeof menuOutput>) => {
        const safe = d.dishes.filter((dish) => dish.blocked === null).length;
        return `${d.restaurant.name}: ${safe} of ${d.dishes.length} dishes suit you`;
      },
    },
    add_to_cart: {
      title: (i) =>
        i.quantity === 0
          ? "Remove from cart"
          : i.mode === "set"
            ? "Change the quantity"
            : "Add to cart",
      result: cartSummary,
    },
    view_cart: { title: () => "View the cart", result: cartSummary },
    preview_order: {
      title: () => "Preview the order",
      result: (d: Preview) => `${rupees(d.total)}, about ${d.eta_minutes} min`,
    },
    place_order: { title: () => "Place the order", result: orderSummary },
    track_order: { title: () => "Track the order", result: orderSummary },
    cancel_order: { title: () => "Cancel the order", result: orderSummary },
    remember_preference: {
      title: (i) => `Remember “${i.note}”`,
      result: (d: { reason?: string }) => d.reason ?? "Saved",
    },
    forget_preference: {
      title: (i) => `Forget “${i.note}”`,
      result: (d: { removed: boolean }) => (d.removed ? "Removed" : "It wasn't saved"),
    },
  };

export function describeStep(toolName: string, input: unknown, output?: unknown): Step {
  const tool = Object.hasOwn(TOOLS, toolName) ? TOOLS[toolName] : undefined;
  const title = tool ? tool.title((input ?? {}) as Input) : toolName;
  if (output === undefined) return { title };
  const { data, failure } = readResult(output);
  if (failure) {
    return { title, failure: { ...failure, message: FAILURES[failure.code] ?? failure.message } };
  }
  return { title, result: tool?.result(data as never) };
}
