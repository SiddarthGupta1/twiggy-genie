"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, getToolName, isToolUIPart, type UIMessage } from "ai";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { rupees } from "@/lib/format";
import type { Preference } from "@/lib/genie/memory";
import type { Preview } from "@/lib/genie/trace";
import type { Usual } from "@/lib/genie/usuals";
import { CartPanel } from "../cart-panel";
import { useCart } from "../cart-provider";
import { MemoryPanel } from "./memory-panel";
import { lastResult, Message } from "./message";
import { speak, VoiceButton } from "./voice";

const transport = new DefaultChatTransport({ api: "/api/chat" });
const CART_TOOLS = ["add_to_cart", "place_order"];
/** A placed order can change what the user's usual is. */
const MEMORY_TOOLS = ["remember_preference", "forget_preference", "place_order"];
/** Close enough to the end of the page to keep following new messages. */
const FOLLOW_PX = 80;

type Props = {
  userId: string;
  starters: string[];
  preferences: Preference[];
  usuals: Usual[];
};

export function GenieChat({ userId, starters, preferences, usuals }: Props) {
  const router = useRouter();
  const { cart, reload } = useCart();
  const { messages, setMessages, sendMessage, status, stop, error, clearError } = useChat({
    transport,
  });
  const [input, setInput] = useState("");
  const [voiceProblem, setVoiceProblem] = useState("");
  /** Set when the message was spoken, so the reply is spoken too. */
  const usedVoice = useRef(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLOListElement>(null);
  const following = useRef(true);
  const working = status === "submitted" || status === "streaming";

  // Keep the chat while the user looks at the cart or an order, in this tab only.
  const storageKey = `genie:${userId}`;
  const restore = useEffectEvent(() => {
    const saved = sessionStorage.getItem(storageKey);
    if (saved) setMessages(JSON.parse(saved) as UIMessage[]);
  });
  useEffect(() => restore(), []);
  useEffect(() => {
    if (!working && messages.length > 0) {
      sessionStorage.setItem(storageKey, JSON.stringify(messages));
    }
  }, [working, messages, storageKey]);

  // The cart and memory live on the server, so read them again when Genie changes them.
  const cartChanges = countFinished(messages, CART_TOOLS);
  const memoryChanges = countFinished(messages, MEMORY_TOOLS);
  const refreshCart = useEffectEvent(() => void reload());
  useEffect(() => {
    if (cartChanges > 0) refreshCart();
  }, [cartChanges]);
  useEffect(() => {
    if (memoryChanges > 0) router.refresh();
  }, [memoryChanges, router]);

  // Follow the conversation as it grows, unless the user has scrolled up to read.
  useEffect(() => {
    const page = document.documentElement;
    let followedHeight = 0;
    const onScroll = () => {
      const nearEnd = page.scrollHeight - window.innerHeight - window.scrollY < FOLLOW_PX;
      if (nearEnd) following.current = true;
      // If the page has also grown, new content moved the end away, not the user.
      else if (page.scrollHeight === followedHeight) following.current = false;
    };
    const growth = new ResizeObserver(() => {
      // An empty chat has nothing to follow, and scrolling would hide the page title.
      if (!following.current || !log.current?.childElementCount) return;
      followedHeight = page.scrollHeight;
      window.scrollTo({ top: followedHeight });
    });
    if (log.current) growth.observe(log.current);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      growth.disconnect();
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  const speakReply = useEffectEvent(() => {
    const last = messages.at(-1);
    if (!usedVoice.current || last?.role !== "assistant") return;
    usedVoice.current = false;
    speak(last.parts.map((part) => (part.type === "text" ? part.text : "")).join(" "));
  });
  useEffect(() => {
    if (!working) speakReply();
  }, [working]);

  function send(text: string) {
    if (!text.trim() || working) return;
    clearError();
    setVoiceProblem("");
    setInput("");
    following.current = true;
    void sendMessage({ text: text.trim() });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    send(input);
  }

  function sendOnEnter(event: KeyboardEvent) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send(input);
  }

  function startAgain() {
    void stop();
    window.speechSynthesis?.cancel();
    clearError();
    setMessages([]);
    sessionStorage.removeItem(storageKey);
    box.current?.focus();
  }

  const yes = working ? null : waitingForYes(messages);
  const dishes = cart.items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex min-h-[calc(100dvh-10rem)] flex-col">
        <div className="flex items-baseline justify-between gap-4">
          <h1 className="text-3xl font-bold">Genie</h1>
          {messages.length > 0 && (
            <button type="button" className="link text-sm" onClick={startAgain}>
              New chat
            </button>
          )}
        </div>

        {messages.length === 0 && (
          <div className="mt-4">
            <p className="text-muted">
              Say what you feel like eating. Genie finds it, checks it against your diet and
              allergies, and shows you the order before placing it.
            </p>
            <ul className="mt-5 flex flex-wrap gap-2">
              {starters.map((text) => (
                <li key={text}>
                  <button type="button" className="btn btn-quiet" onClick={() => send(text)}>
                    {text}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <ol ref={log} role="log" aria-label="Conversation" className="mt-5 grid gap-5">
          {messages.map((message) => (
            <Message key={message.id} message={message} />
          ))}
          {status === "submitted" && <li className="text-muted text-sm">Genie is thinking…</li>}
        </ol>

        {error && (
          <p role="alert" className="bg-chilli-soft text-chilli mt-4 rounded-lg p-3 text-sm">
            {errorText(error)}
          </p>
        )}

        <div className="bg-page sticky bottom-0 mt-auto pt-4 pb-4">
          {yes && (
            <button
              type="button"
              className="btn btn-primary mb-3"
              onClick={() => send(yes.message)}
            >
              {yes.label}
            </button>
          )}
          {dishes > 0 && (
            <p className="mb-2 text-sm lg:hidden">
              <Link href="/cart" className="link">
                Cart: {dishes} {dishes === 1 ? "dish" : "dishes"}, {rupees(cart.total)}
              </Link>
            </p>
          )}
          {voiceProblem && (
            <p role="alert" className="text-chilli mb-2 text-sm">
              {voiceProblem}
            </p>
          )}
          <form onSubmit={submit} className="flex items-end gap-2">
            <label htmlFor="message" className="sr-only">
              Message Genie
            </label>
            <textarea
              id="message"
              ref={box}
              rows={1}
              maxLength={1000}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={sendOnEnter}
              placeholder={yes ? "Or say what to change" : "What do you feel like eating?"}
              className="input field-sizing-content max-h-40 min-h-11 resize-none py-2.5"
            />
            <VoiceButton
              disabled={working}
              onText={(text) => {
                setVoiceProblem("");
                setInput(text);
                usedVoice.current = true;
              }}
              onProblem={setVoiceProblem}
            />
            {working ? (
              <button type="button" className="btn btn-quiet min-h-11" onClick={() => void stop()}>
                Stop
              </button>
            ) : (
              <button type="submit" className="btn btn-primary min-h-11" disabled={!input.trim()}>
                Send
              </button>
            )}
          </form>
        </div>
      </div>

      <aside className="grid gap-4 lg:sticky lg:top-6">
        <div className="hidden lg:block">
          <CartPanel />
        </div>
        <MemoryPanel preferences={preferences} usuals={usuals} />
      </aside>
    </div>
  );
}

function countFinished(messages: UIMessage[], tools: string[]): number {
  return messages
    .flatMap((m) => m.parts)
    .filter(
      (p) => isToolUIPart(p) && p.state === "output-available" && tools.includes(getToolName(p)),
    ).length;
}

/** The button for the question Genie just asked, if the last reply left an order waiting. */
function waitingForYes(messages: UIMessage[]): { label: string; message: string } | null {
  const last = messages.at(-1);
  if (last?.role !== "assistant") return null;
  if (lastResult(last, "place_order")?.failure?.code === "ACKNOWLEDGEMENT_REQUIRED") {
    const shown = messages.findLast((m) => lastResult(m, "preview_order")?.data);
    const preview = lastResult(shown, "preview_order")?.data as Preview | undefined;
    if (!preview) return null;
    const total = rupees(preview.total);
    return { label: `Yes, order for ${total}`, message: `Yes, place it for ${total}` };
  }
  if (lastResult(last, "preview_order")?.data) {
    return { label: "Yes, place the order", message: "Yes, place the order" };
  }
  return null;
}

/** A refused request arrives as our JSON error. A failure mid-reply arrives as plain text. */
function errorText(error: Error): string {
  try {
    return JSON.parse(error.message).error.message;
  } catch {
    return error.message;
  }
}
