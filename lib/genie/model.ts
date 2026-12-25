import { google } from "@ai-sdk/google";
import { APICallError, RetryError, wrapLanguageModel } from "ai";

type Model = ReturnType<typeof wrapLanguageModel>;
type Answer = Awaited<ReturnType<Model["doStream"]>>;
type Part = Answer["stream"] extends ReadableStream<infer P> ? P : never;

/**
 * Best first. The free Gemini tier limits each model separately, and any of them can be
 * overloaded, so Genie moves down the list instead of failing.
 */
export const MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.8-flash"];
/** A model that hasn't started to answer by now counts as unavailable. */
const START_WITHIN_MS = 8_000;
/** Skip a failed model for a while instead of waiting for it to fail again. */
const PAUSE_MS = 30_000;

/** A failed request is an APICallError. A failure inside a stream is a plain object. */
function statusOf(error: unknown): number | undefined {
  if (APICallError.isInstance(error)) return error.statusCode ?? 500;
  if (typeof error !== "object" || error === null || !("statusCode" in error)) return undefined;
  return typeof error.statusCode === "number" ? error.statusCode : undefined;
}

/** Overloaded, rate limited, retired or too slow. A bad request would fail everywhere. */
export function isUnavailable(error: unknown): boolean {
  if (RetryError.isInstance(error)) return isUnavailable(error.lastError);
  if (error instanceof DOMException && error.name === "TimeoutError") return true;
  const status = statusOf(error);
  if (status === undefined) return false;
  return status === 404 || status === 429 || status >= 500;
}

/** Sent before a model has said anything, so they don't show that it is working. */
const PREAMBLE: Part["type"][] = ["stream-start", "response-metadata", "raw"];

/**
 * Waits for the first real part of an answer. Google can accept a request and then report that
 * it is overloaded inside the stream, which would otherwise be too late to change model.
 */
async function firstPartOf(answer: Answer): Promise<Answer> {
  const reader = answer.stream.getReader();
  const seen: Part[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value.type === "error" && isUnavailable(value.error)) {
      await reader.cancel();
      throw value.error;
    }
    seen.push(value);
    if (!PREAMBLE.includes(value.type)) break;
  }
  const stream = new ReadableStream<Part>({
    start: (controller) => seen.forEach((part) => controller.enqueue(part)),
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    cancel: (reason) => reader.cancel(reason),
  });
  return { ...answer, stream };
}

async function start(model: Model, params: Parameters<Model["doStream"]>[0], withinMs: number) {
  const slow = new AbortController();
  const timer = setTimeout(
    () => slow.abort(new DOMException("The model took too long to start.", "TimeoutError")),
    withinMs,
  );
  const signals = params.abortSignal ? [slow.signal, params.abortSignal] : [slow.signal];
  try {
    const answer = await model.doStream({ ...params, abortSignal: AbortSignal.any(signals) });
    return await firstPartOf(answer);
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

/** Genie's model. `wrap` lets the evals count what each one uses. */
export function createGenieModel(wrap: (model: Model) => Model = (model) => model): Model {
  return withBackups(MODELS.map((id) => wrap(google(id))) as [Model, ...Model[]]);
}

export const genieModel = createGenieModel();
