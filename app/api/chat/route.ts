import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  pruneMessages,
  safeValidateUIMessages,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { z } from "zod";
import { deleteToken, issueToken } from "@/lib/auth/tokens";
import { viewCart } from "@/lib/commerce/cart";
import { CommerceError } from "@/lib/commerce/errors";
import { runGenie } from "@/lib/genie/agent";
import { replyLanguage } from "@/lib/genie/language";
import { listPreferences, memoryTools } from "@/lib/genie/memory";
import { genieModel, isUnavailable } from "@/lib/genie/model";
import { buildInstructions } from "@/lib/genie/prompt";
import { connectTwiggy } from "@/lib/genie/twiggy";
import { listUsuals } from "@/lib/genie/usuals";
import { readBody, withUser } from "@/lib/http/api";
import { limitTries } from "@/lib/http/rate-limit";
import { mcpHandler } from "@/lib/mcp/handler";

export const maxDuration = 60;

const MAX_CHARACTERS = 1000;
/** Older messages are dropped. Genie can always look at the cart and orders again. */
const MAX_MESSAGES = 40;
/** Clears itself up even if the turn dies before it can delete the token. */
const TOKEN_TTL_DAYS = 10 / (24 * 60);

const textOf = (message: UIMessage) =>
  message.parts.map((p) => (p.type === "text" ? p.text : "")).join(" ");

/** Checks the conversation the browser sent. Nothing in it is trusted to approve an order. */
async function readConversation(request: Request): Promise<UIMessage[]> {
  const body = await readBody(request, z.object({ messages: z.array(z.unknown()).min(1) }));
  const checked = await safeValidateUIMessages({ messages: body.messages.slice(-MAX_MESSAGES) });
  if (!checked.success) throw new CommerceError("INVALID_INPUT", "That conversation isn't valid.");

  const messages = checked.data.filter((m) => m.role !== "system");
  const last = messages.at(-1);
  if (last?.role !== "user") throw new CommerceError("INVALID_INPUT", "Send a message first.");
  if (textOf(last).length > MAX_CHARACTERS) {
    throw new CommerceError("INVALID_INPUT", `Keep it under ${MAX_CHARACTERS} characters.`);
  }
  return messages.slice(messages.findIndex((m) => m.role === "user"));
}

/** One Genie turn, streamed. Genie uses the real MCP server, signed in as this user. */
export const POST = withUser(
  async ({ db, user, request }) => {
    const conversation = await readConversation(request);
    await limitTries(db, "chat", user.userId);
    const [token, cart, preferences, usuals] = await Promise.all([
      issueToken(db, user.userId, { label: "Genie", ttlDays: TOKEN_TTL_DAYS }),
      viewCart(db, user),
      listPreferences(db, user.userId),
      listUsuals(db, user),
    ]);
    const twiggy = await connectTwiggy({
      url: new URL("/mcp", request.url).href,
      token,
      fetch: mcpHandler,
    });
    const tools = { ...(await twiggy.tools()), ...memoryTools(db, user.userId) };

    const result = runGenie({
      model: genieModel,
      instructions: buildInstructions({
        user,
        cart,
        preferences: preferences.map((p) => p.note),
        usuals,
        language: replyLanguage(conversation.filter((m) => m.role === "user").map(textOf)),
        toolGuide: twiggy.instructions ?? "",
      }),
      messages: pruneMessages({
        messages: await convertToModelMessages(conversation, {
          tools,
          ignoreIncompleteToolCalls: true,
        }),
        toolCalls: "before-last-20-messages",
      }),
      tools,
      abortSignal: request.signal,
      onFinished: async () => {
        await Promise.all([twiggy.close(), deleteToken(db, token)]);
      },
    });
    return createUIMessageStreamResponse({
      stream: toUIMessageStream({
        stream: result.stream,
        tools,
        sendReasoning: false,
        originalMessages: conversation,
        onError: (error) =>
          isUnavailable(error)
            ? "Genie is very busy right now. Try again in a minute."
            : "Something went wrong. Please try again.",
      }),
    });
  },
  { sessionOnly: true },
);
