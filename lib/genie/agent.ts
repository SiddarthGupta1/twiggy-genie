import { isStepCount, streamText, type LanguageModel, type ModelMessage, type ToolSet } from "ai";
import { readResult } from "./trace";

/** Enough for a search, a swap and a preview with a few retries, and a cap on runaway loops. */
export const MAX_STEPS = 12;

type StepCalls = { toolCalls: readonly { toolName: string }[] };
type StepResults = { toolResults: readonly { toolName: string; output: unknown }[] };

/**
 * Once an order has been previewed, or place_order has answered, only the user can move it
 * forward. So place_order is switched off until they send another message, and the model
 * can't preview an order and approve it by itself.
 */
export function toolsAllowed(names: string[], steps: readonly StepCalls[]): string[] {
  const waitingForUser = steps.some((step) =>
    step.toolCalls.some((c) => c.toolName === "preview_order" || c.toolName === "place_order"),
  );
  return waitingForUser ? names.filter((name) => name !== "place_order") : names;
}

/** True once place_order has asked for a second yes. Only the user can give it, so stop there. */
export function needsSecondYes(steps: readonly StepResults[]): boolean {
  return steps.some((step) =>
    step.toolResults.some(
      ({ toolName, output }) =>
        toolName === "place_order" &&
        readResult(output).failure?.code === "ACKNOWLEDGEMENT_REQUIRED",
    ),
  );
}

type Turn = {
  model: LanguageModel;
  instructions: string;
  messages: ModelMessage[];
  tools: ToolSet;
  abortSignal?: AbortSignal;
  /** Runs once, however the turn ends. */
  onFinished?: () => Promise<void>;
};

/** One turn: the model calls tools until it has a reply for the user. */
export function runGenie({ model, instructions, messages, tools, abortSignal, onFinished }: Turn) {
  let finished = false;
  const finish = async () => {
    if (finished) return;
    finished = true;
    await onFinished?.();
  };
  return streamText({
    model,
    instructions,
    messages,
    tools,
    abortSignal,
    stopWhen: isStepCount(MAX_STEPS),
    prepareStep: ({ steps, stepNumber }) => {
      const mustReply = stepNumber === MAX_STEPS - 1 || needsSecondYes(steps);
      // Offer no tools at all, instead of toolChoice "none": small models sometimes call one
      // anyway, and the SDK then fails the whole turn. The evals caught this.
      return { activeTools: mustReply ? [] : toolsAllowed(Object.keys(tools), steps) };
    },
    providerOptions: { google: { thinkingConfig: { thinkingLevel: "low" } } },
    onEnd: finish,
    onAbort: finish,
    onError: async ({ error }) => {
      console.error("Genie turn failed:", error instanceof Error ? error.message : error);
      await finish();
    },
  });
}
