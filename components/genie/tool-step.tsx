import type { DynamicToolUIPart, ToolUIPart } from "ai";
import { getToolName } from "ai";
import { describeStep } from "@/lib/genie/trace";

/** One tool call: what Genie did, what came back, and the raw details for anyone who opens it. */
export function ToolStep({ part }: { part: ToolUIPart | DynamicToolUIPart }) {
  const name = getToolName(part);
  const failed = part.state === "output-error";
  const step = describeStep(name, part.input, part.output);
  const running = !failed && part.output === undefined;
  const refused = failed || step.failure !== undefined;

  return (
    <details className="group text-sm">
      <summary className="hover:text-ink text-muted flex cursor-pointer list-none items-baseline gap-2 py-0.5">
        <span
          aria-hidden
          className={`size-2 shrink-0 self-center rounded-full ${running ? "bg-marigold motion-safe:animate-pulse" : refused ? "bg-chilli" : "bg-leaf"}`}
        />
        <span className="min-w-0">
          <span className="font-medium">{step.title}</span>
          {running && <span>…</span>}
          {step.result && <span>: {step.result}</span>}
          {refused && (
            <span className="text-chilli">
              :{" "}
              {step.failure?.message ??
                (name === "place_order" ? "Not without your yes first." : "That didn't work.")}
            </span>
          )}
        </span>
      </summary>
      <div className="border-line text-muted my-1 ml-[3px] grid gap-2 border-l-2 pl-3 text-xs">
        <p>
          Tool: <code>{name}</code>
        </p>
        <Raw label="Sent" value={part.input} />
        {part.output !== undefined && <Raw label="Got back" value={plainOutput(part.output)} />}
      </div>
    </details>
  );
}

/** MCP results carry the same data twice, as text and as structure. Show it once. */
function plainOutput(output: unknown): unknown {
  if (typeof output !== "object" || output === null) return output;
  if ("structuredContent" in output) return output.structuredContent;
  return "content" in output ? output.content : output;
}

function Raw({ label, value }: { label: string; value: unknown }) {
  return (
    <div>
      <p>{label}</p>
      <pre tabIndex={0} className="bg-page max-h-48 overflow-auto rounded-md p-2">
        {JSON.stringify(value ?? {}, null, 2)}
      </pre>
    </div>
  );
}
