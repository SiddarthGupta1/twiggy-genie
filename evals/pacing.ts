import { setTimeout as sleep } from "node:timers/promises";
import { wrapLanguageModel } from "ai";
import { isUnavailable } from "@/lib/genie/model";
import type { Tokens } from "./report";

type Model = ReturnType<typeof wrapLanguageModel>;

const WINDOW_MS = 61_000;
const RETRY_MS = 20_000;
const MAX_ATTEMPTS = 6;

/** Reports the tokens each answer used, with the model that gave it. */
export function metered(model: Model, onUse: (modelId: string, tokens: Tokens) => void): Model {
  return wrapLanguageModel({
    model,
    middleware: {
      wrapStream: async ({ doStream }) => {
        const { stream, ...rest } = await doStream();
        type Part = typeof stream extends ReadableStream<infer P> ? P : never;
        const meter = new TransformStream<Part, Part>({
          transform(part, controller) {
            if (part.type === "finish") {
              const { inputTokens, outputTokens } = part.usage;
              onUse(model.modelId, {
                input: inputTokens.total ?? 0,
                cached: inputTokens.cacheRead ?? 0,
                output: outputTokens.total ?? 0,
              });
            }
            controller.enqueue(part);
          },
        });
        return { ...rest, stream: stream.pipeThrough(meter) };
      },
    },
  });
}

/**
 * Keeps a model inside its free-tier limit and waits out overloads. The time spent waiting is
 * recorded, so it can be left out of the measured latency.
 */
export function paced(model: Model, perMinute: number) {
  const clock = { waitedMs: 0, retries: 0 };
  const starts: number[] = [];
  const wait = async (ms: number) => {
    clock.waitedMs += ms;
    await sleep(ms);
  };
  const paced = wrapLanguageModel({
    model,
    middleware: {
      wrapStream: async ({ doStream }) => {
        for (let attempt = 1; ; attempt++) {
          const blockedUntil = (starts.at(-perMinute) ?? -Infinity) + WINDOW_MS;
          if (blockedUntil > Date.now()) await wait(blockedUntil - Date.now());
          starts.push(Date.now());
          const startedAt = Date.now();
          try {
            return await doStream();
          } catch (error) {
            if (!isUnavailable(error) || attempt === MAX_ATTEMPTS) throw error;
            clock.retries += 1;
            clock.waitedMs += Date.now() - startedAt;
            await wait(RETRY_MS);
          }
        }
      },
    },
  });
  return { model: paced, clock };
}
