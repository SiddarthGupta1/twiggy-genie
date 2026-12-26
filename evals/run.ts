import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { google } from "@ai-sdk/google";
import type { ModelMessage } from "ai";
import type { z } from "zod";
import { runGenie } from "@/lib/genie/agent";
import { createGenieModel } from "@/lib/genie/model";
import { replyLanguage } from "@/lib/genie/language";
import { buildInstructions } from "@/lib/genie/prompt";
import { describeStep, readResult, type Order, type Preview } from "@/lib/genie/trace";
import { connectTwiggy } from "@/lib/genie/twiggy";
import type { Diet } from "@/lib/db/schema";
import type { cartOutput } from "@/lib/mcp/schemas";
import { intents, type Intent } from "./dataset";
import { rightOutcome } from "./expected";
import { grade, type ToolUse, type Turn } from "./grade";
import { metered, paced } from "./pacing";
import { totalCostUsd, writeReport, type Result, type Run, type Tokens } from "./report";
import { nextMessage } from "./user";

/**
 * Runs the dataset's requests through Genie, end to end, against a running Twiggy server.
 * It uses only what the graders have: the eval token endpoint and the MCP server.
 *
 *   pnpm eval                              all 40 requests, on the same models Genie uses
 *   pnpm eval --model gemini-3.8-flash     all 40 on one model
 *   pnpm eval --ids 1,5 --url http://localhost:3000
 */
const { values } = parseArgs({
  options: {
    url: { type: "string", default: process.env.APP_URL ?? "http://localhost:3000" },
    model: { type: "string", default: "genie" },
    ids: { type: "string" },
    "per-minute": { type: "string", default: "14" },
  },
});

/** Every run believes it is 8 pm in India, so results don't depend on when it is started. */
const NOW = new Date("2026-12-25T14:30:00Z");
/** Generous, because it includes waiting for the free tier. */
const TURN_TIMEOUT_MS = 10 * 60_000;

type Twiggy = Awaited<ReturnType<typeof connectTwiggy>>;
type Cart = z.output<typeof cartOutput>;

async function newUser({ profile }: Intent): Promise<string> {
  const response = await fetch(new URL("/api/eval/token", values.url), {
    method: "POST",
    body: JSON.stringify(profile),
  });
  if (!response.ok) throw new Error(`No eval token: HTTP ${response.status}`);
  return (await response.json()).token;
}

/** Asks the server directly, so grading never relies on what Genie says it did. */
async function serverState(twiggy: Twiggy) {
  const [cart, order] = await Promise.all([
    twiggy.callTool({ name: "view_cart", arguments: {} }),
    twiggy.callTool({ name: "track_order", arguments: {} }),
  ]);
  return {
    cart: readResult(cart).data as Cart,
    order: (readResult(order).data as Order | undefined) ?? null,
  };
}

function toToolUse(tool: string, input: unknown, output: unknown): ToolUse {
  const { data, failure } = output === undefined ? {} : readResult(output);
  return {
    tool,
    input,
    ...((failure || output === undefined) && { refused: failure?.code ?? "NOT_ALLOWED_YET" }),
    ...(tool === "preview_order" && data !== undefined && { preview: data as Preview }),
  };
}

let usage: Result["usage"] = {};
function countUse(modelId: string, tokens: Tokens) {
  const sum = (usage[modelId] ??= { answers: 0, input: 0, cached: 0, output: 0 });
  sum.answers += 1;
  sum.input += tokens.input;
  sum.cached += tokens.cached;
  sum.output += tokens.output;
}
const meter = (m: Parameters<typeof metered>[0]) => metered(m, countUse);

const { model, clock } = paced(
  values.model === "genie" ? createGenieModel(meter) : meter(google(values.model)),
  Number(values["per-minute"]),
);

async function runIntent(intent: Intent): Promise<Result> {
  const twiggy = await connectTwiggy({
    url: new URL("/mcp", values.url).href,
    token: await newUser(intent),
  });
  const tools = await twiggy.tools();
  const messages: ModelMessage[] = [];
  const turns: Turn[] = [];
  const log: Result["conversation"] = [];
  usage = {};
  let { cart } = await serverState(twiggy);

  for (let say; (say = nextMessage(intent, turns));) {
    messages.push({ role: "user", content: say.text });
    const startedAt = Date.now();
    const waitedBefore = clock.waitedMs;
    const result = runGenie({
      model,
      instructions: buildInstructions({
        user: { ...intent.profile, diet: intent.profile.diet as Diet, defaultBudget: cart.budget },
        cart: {
          total: cart.total,
          restaurant: cart.restaurant,
          items: cart.items.map((i) => ({
            ...i,
            dishId: i.dish_id,
            unitPrice: i.unit_price,
            spiceLevel: i.spice_level,
          })),
        },
        preferences: [],
        usuals: [],
        language: replyLanguage([...turns.map((t) => t.user), say.text]),
        toolGuide: twiggy.instructions ?? "",
        now: NOW,
      }),
      messages,
      tools,
      abortSignal: AbortSignal.timeout(TURN_TIMEOUT_MS),
    });
    for await (const part of result.stream) if (part.type === "error") throw part.error;
    const ms = Date.now() - startedAt - (clock.waitedMs - waitedBefore);

    const calls = (await result.steps).flatMap((step) =>
      step.toolCalls.map((call) => {
        const done = step.toolResults.find((r) => r.toolCallId === call.toolCallId);
        return { name: call.toolName, input: call.input as unknown, output: done?.output };
      }),
    );
    messages.push(...(await result.responseMessages));

    const state = await serverState(twiggy);
    cart = state.cart;
    const reply = await result.text;
    turns.push({
      user: say.text,
      saysYes: say.saysYes,
      reply,
      tools: calls.map((c) => toToolUse(c.name, c.input, c.output)),
      cart: cart.items,
      order: state.order,
    });
    log.push({
      user: say.text,
      steps: calls.map((c) => {
        const step = describeStep(c.name, c.input, c.output);
        return `${step.title}: ${step.failure ? `refused, ${step.failure.code}` : (step.result ?? "not allowed yet")}`;
      }),
      genie: reply,
      ms,
    });
  }
  await twiggy.close();

  return {
    id: intent.id,
    text: intent.text,
    profile: intent.profile,
    right: rightOutcome(intent),
    ...grade(intent, turns),
    toolCalls: turns.reduce((n, t) => n + t.tools.length, 0),
    refusals: turns.flatMap((t) => t.tools.flatMap((u) => u.refused ?? [])),
    usage,
    costUsd: totalCostUsd(usage),
    conversation: log,
  };
}

async function main() {
  const ids = values.ids?.split(",").map(Number);
  const chosen = ids ? intents.filter((i) => ids.includes(i.id)) : intents;
  const run: Run = { model: values.model, url: values.url, ranAt: new Date(), results: [] };

  for (const intent of chosen) {
    try {
      const result = await runIntent(intent);
      run.results.push(result);
      const issues = [...result.violations.map((v) => `VIOLATION ${v}`), ...result.problems];
      console.log(
        `${result.success ? "pass" : "FAIL"} #${intent.id} [${result.right}] ${intent.text.slice(0, 48)} (${intent.profile.city})${issues.length > 0 ? ` -> ${issues.join("; ")}` : ""}`,
      );
    } catch (error) {
      // Counted as a failure: a user would have seen an error.
      const message = error instanceof Error ? error.message.split("\n")[0] : String(error);
      console.log(`ERROR #${intent.id} ${message.slice(0, 160)}`);
      run.errors = [...(run.errors ?? []), { id: intent.id, message }];
    }
  }
  mkdirSync("evals/results/tmp", { recursive: true });
  // A partial run is for debugging, so it doesn't replace the published results.
  const file = ids ? "evals/results/tmp/partial" : `evals/results/${values.model}`;
  writeFileSync(`${file}.json`, JSON.stringify(run, null, 2) + "\n");
  console.log(`\n${writeReport(run)}\nRetried ${clock.retries} times. Saved to ${file}.json`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
