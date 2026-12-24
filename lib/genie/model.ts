import { google } from "@ai-sdk/google";
import { APICallError, RetryError, wrapLanguageModel } from "ai";

type Model = ReturnType<typeof wrapLanguageModel>;

/**
 * Best first. The free Gemini tier limits each model separately, and any of them can be
 * overloaded, so Genie moves down the list instead of failing.
 */
const MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.8-flash"];
/** A model that hasn't started to answer by now counts as unavailable. */
const START_WITHIN_MS = 8_000;
/** Skip a failed model for a while instead of waiting for it to fail again. */
const PAUSE_MS = 30_000;

/** Overloaded, rate limited, retired or too slow. A bad request would fail everywhere. */
export function isUnavailable(error: unknown): boolean {
  if (RetryError.isInstance(error)) return isUnavailable(error.lastError);
  if (error instanceof DOMException && error.name === "TimeoutError") return true;
  if (!APICallError.isInstance(error)) return false;
  const status = error.statusCode ?? 500;
  return status === 404 || status === 429 || status >= 500;
}

async function start(model: Model, params: Parameters<Model["doStream"]>[0], withinMs: number) {
  const slow = new AbortController();
  const timer = setTimeout(
    () => slow.abort(new DOMException("The model took too long to start.", "TimeoutError")),
    withinMs,
  );
  const signals = params.abortSignal ? [slow.signal, params.abortSignal] : [slow.signal];
  try {
    return await model.doStream({ ...params, abortSignal: AbortSignal.any(signals) });
  } finally {
    clearTimeout(timer);
  }
}

/** One model made of several: each request goes to the first one that is available. */
export function withBackups(models: [Model, ...Model[]], startWithinMs = START_WITHIN_MS): Model {
  const pausedUntil = new Map<Model, number>();
  return wrapLanguageModel({
    model: models[0],
    middleware: {
      wrapStream: async ({ params }) => {
        const ready = models.filter((m) => (pausedUntil.get(m) ?? 0) <= Date.now());
        let failure: unknown;
        for (const model of ready.length > 0 ? ready : models) {
          try {
            return await start(model, params, startWithinMs);
          } catch (error) {
            if (params.abortSignal?.aborted || !isUnavailable(error)) throw error;
            pausedUntil.set(model, Date.now() + PAUSE_MS);
            failure = error;
          }
        }
        throw failure;
      },
    },
  });
}

export const genieModel = withBackups(MODELS.map((id) => google(id)) as [Model, ...Model[]]);
