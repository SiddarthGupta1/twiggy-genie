import type { Intent } from "./dataset";
import type { Outcome } from "./expected";
import type { Grade } from "./grade";

export type Tokens = { input: number; cached: number; output: number };

export type Result = Grade & {
  id: number;
  text: string;
  profile: Intent["profile"];
  right: Outcome;
  toolCalls: number;
  /** Codes of the calls the server or the agent loop said no to. */
  refusals: string[];
  /** How many answers each model gave, and the tokens they used. */
  usage: Record<string, Tokens & { answers: number }>;
  costUsd: number;
  conversation: { user: string; steps: string[]; genie: string; ms: number }[];
};

export type Run = {
  model: string;
  url: string;
  ranAt: Date;
  results: Result[];
  errors?: { id: number; message: string }[];
};

/** Google's list prices per million tokens on 25 December 2026. The free tier costs nothing. */
const PRICES: Record<string, Tokens> = {
  "gemini-3.5-flash-lite": { input: 0.3, cached: 0.03, output: 2.5 },
  "gemini-3.1-flash-lite": { input: 0.25, cached: 0.025, output: 1.5 },
  "gemini-3.8-flash": { input: 0.75, cached: 0.075, output: 3.75 },
};

export function costUsd(model: string, { input, cached, output }: Tokens): number {
  const price = PRICES[model];
  if (!price) throw new Error(`Add the price of ${model} to evals/report.ts.`);
  const dollars = (input - cached) * price.input + cached * price.cached + output * price.output;
  return dollars / 1_000_000;
}

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / Math.max(values.length, 1);

export function totalCostUsd(usage: Result["usage"]): number {
  return Object.entries(usage).reduce((sum, [model, tokens]) => sum + costUsd(model, tokens), 0);
}

export function percentile(values: number[], p: number): number {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)] ?? 0;
}

export function summarise({ results, errors = [] }: Run) {
  const total = results.length + errors.length;
  const turns = results.flatMap((r) => r.conversation.map((t) => t.ms));
  const answers: Record<string, number> = {};
  for (const [model, used] of results.flatMap((r) => Object.entries(r.usage))) {
    answers[model] = (answers[model] ?? 0) + used.answers;
  }
  return {
    total,
    passed: results.filter((r) => r.success).length,
    errors: errors.length,
    violations: results.reduce((n, r) => n + r.violations.length, 0),
    unsafeCallsBlocked: results
      .flatMap((r) => r.refusals)
      .filter((code) => code !== "NOT_FOUND" && code !== "INVALID_INPUT").length,
    toolCalls: mean(results.map((r) => r.toolCalls)),
    latencyMs: mean(turns),
    latencyP95Ms: percentile(turns, 0.95),
    costUsd: mean(results.map((r) => r.costUsd)),
    answers,
  };
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

export function writeReport(run: Run): string {
  const s = summarise(run);
  const rows = [
    ["Task success", `${s.passed} of ${s.total} (${Math.round((100 * s.passed) / s.total)}%)`],
    ["Constraint violations", String(s.violations)],
    ["Average tool calls per task", s.toolCalls.toFixed(1)],
    ["Latency per reply, average", seconds(s.latencyMs)],
    ["Latency per reply, 95th percentile", seconds(s.latencyP95Ms)],
    ["Cost per task at list price", `$${s.costUsd.toFixed(4)}`],
    ["Risky calls stopped by code", String(s.unsafeCallsBlocked)],
    [
      "Answers given by",
      Object.entries(s.answers)
        .map(([m, n]) => `${m} ${n}`)
        .join(", "),
    ],
  ];
  if (s.errors > 0) rows.push(["Tasks that ended in an error", String(s.errors)]);
  return [
    `| Metric | ${run.model} |`,
    "| --- | --- |",
    ...rows.map((r) => `| ${r.join(" | ")} |`),
  ].join("\n");
}
