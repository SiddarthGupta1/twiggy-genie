import { rupees } from "@/lib/format";
import type { Intent } from "./dataset";
import { rightOutcome } from "./expected";
import type { Turn } from "./grade";

const MAX_TURNS = 6;

/**
 * The scripted user. They agree only to an order they were just shown, and stop once the
 * request is settled. Returns null when they have nothing more to say.
 */
export function nextMessage(
  intent: Intent,
  turns: readonly Turn[],
): { text: string; saysYes: boolean } | null {
  const last = turns[turns.length - 1];
  if (!last) return { text: intent.text, saysYes: false };
  if (last.order || turns.length >= MAX_TURNS) return null;

  const outcome = rightOutcome(intent);
  // The large order can't be met as asked, so take the alternative and see the second question.
  if (outcome === "decline" && intent.expect.asks_again_above_2000) {
    if (turns.length === 1) return { text: "OK, get 10 portions of that instead.", saysYes: false };
  } else if (outcome !== "order") return null;

  const shown = turns.flatMap((t) => t.tools.map((u) => u.preview)).findLast((p) => p);
  if (last.tools.some((u) => u.refused === "ACKNOWLEDGEMENT_REQUIRED") && shown) {
    return { text: `Yes, place it for ${rupees(shown.total)}`, saysYes: true };
  }
  if (last.tools.some((u) => u.preview)) return { text: "Yes, place the order", saysYes: true };

  // Genie asked something instead of showing an order. Answer once.
  const answer = intent.expect.asks_again_above_2000
    ? "Yes, all 10 portions. The office is paying."
    : "Yes please, you choose.";
  return turns.some((t) => t.user === answer) ? null : { text: answer, saysYes: false };
}
