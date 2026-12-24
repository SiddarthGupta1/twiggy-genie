import { getToolName, isToolUIPart, type UIMessage } from "ai";
import { readResult, type Order, type Preview } from "@/lib/genie/trace";
import { LiveOrderCard, PreviewCard } from "./cards";
import { ToolStep } from "./tool-step";

/** The last finished call to a tool in this message, as its data or its refusal. */
export function lastResult(message: UIMessage | undefined, toolName: string) {
  const part = message?.parts.findLast((p) => isToolUIPart(p) && getToolName(p) === toolName);
  if (!part || !isToolUIPart(part) || part.state !== "output-available") return undefined;
  return readResult(part.output);
}

export function Message({ message }: { message: UIMessage }) {
  if (message.role === "user") {
    return (
      <li className="bg-leaf ml-auto max-w-[85%] rounded-2xl rounded-br-sm px-4 py-2.5 text-white">
        <span className="sr-only">You: </span>
        {message.parts.map((part, i) =>
          part.type === "text" ? <Text key={i}>{part.text}</Text> : null,
        )}
      </li>
    );
  }

  const preview = lastResult(message, "preview_order")?.data as Preview | undefined;
  const order = lastResult(message, "place_order")?.data as Order | undefined;
  return (
    <li className="grid max-w-[95%] gap-3">
      <span className="sr-only">Genie: </span>
      {message.parts.map((part, i) => {
        if (isToolUIPart(part)) return <ToolStep key={i} part={part} />;
        if (part.type === "text" && part.text.trim()) return <Text key={i}>{part.text}</Text>;
        return null;
      })}
      {preview && <PreviewCard preview={preview} />}
      {order && <LiveOrderCard id={order.id} />}
    </li>
  );
}

/** Genie is asked for plain text, but models still add bold marks now and then. */
function Text({ children }: { children: string }) {
  return <p className="break-words whitespace-pre-line">{children.replaceAll("**", "")}</p>;
}
