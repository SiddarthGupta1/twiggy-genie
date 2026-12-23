"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, asFailure } from "@/lib/http/client";

type App = {
  label: string;
  steps: string;
  /** The text to paste into the app. */
  config: (url: string, token: string) => string;
};

const asJson = (server: object) => JSON.stringify({ mcpServers: { twiggy: server } }, null, 2);

/** Without the outer braces, for a file that already holds other settings. */
const asEntry = (server: object) => asJson(server).split("\n").slice(1, -1).join("\n") + ",";

const APPS: App[] = [
  {
    label: "Claude Desktop",
    steps:
      "You need Node.js on your computer. In Claude Desktop, open Settings, then Developer, then Edit Config, and open claude_desktop_config.json in a text editor. Paste this right after the first { and keep everything else. If the file already has mcpServers, add only the twiggy part inside it. Save, then quit Claude Desktop completely and open it again.",
    // Claude Desktop starts local programs, so mcp-remote passes messages on to our URL. The
    // header value sits in env because Windows splits arguments that contain a space. The version
    // is pinned because this program handles the user's token.
    config: (url, token) =>
      asEntry({
        command: "npx",
        args: ["-y", "mcp-remote@0.19.1", url, "--header", "Authorization:${TWIGGY_AUTH}"],
        env: { TWIGGY_AUTH: `Bearer ${token}` },
      }),
  },
  {
    label: "Cursor",
    steps: "Paste this into the file .cursor/mcp.json in your home folder, then restart Cursor.",
    config: (url, token) => asJson({ url, headers: { Authorization: `Bearer ${token}` } }),
  },
  {
    label: "Another app",
    steps: "Add a Streamable HTTP server with this address and header.",
    config: (url, token) => `${url}\nAuthorization: Bearer ${token}`,
  },
];

/** `origin` is the site's public address. Without one, as on localhost, the current address is used. */
export function ConnectAssistant({ origin }: { origin?: string }) {
  const router = useRouter();
  const [app, setApp] = useState(APPS[0]);
  const [created, setCreated] = useState<{ app: App; config: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState("");

  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const { token } = await api<{ token: string }>("/api/tokens", "POST", { label: app.label });
      setCreated({ app, config: app.config(`${origin ?? window.location.origin}/mcp`, token) });
      setCopied(false);
      router.refresh();
    } catch (error) {
      setMessage(asFailure(error).message);
    } finally {
      setBusy(false);
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setMessage("Couldn't copy it. Select the text and copy it yourself.");
    }
  }

  return (
    <section className="card p-5 sm:p-6">
      <form onSubmit={create}>
        <fieldset>
          <legend className="label">Which app do you use?</legend>
          <div className="flex flex-wrap gap-2">
            {APPS.map((option) => (
              <label key={option.label} className="choice">
                <input
                  type="radio"
                  name="app"
                  checked={app === option}
                  onChange={() => setApp(option)}
                />
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>
        <button type="submit" className="btn btn-primary mt-4" disabled={busy}>
          {busy ? "Connecting…" : `Connect ${app.label}`}
        </button>
      </form>

      {message && (
        <p role="alert" className="bg-chilli-soft text-chilli mt-4 rounded-lg p-3 text-sm">
          {message}
        </p>
      )}

      {created && (
        <div role="status" className="border-line mt-5 border-t pt-5">
          <h2 className="text-lg font-bold">Finish in {created.app.label}</h2>
          <p className="text-muted mt-1 text-sm">{created.app.steps}</p>
          <pre
            tabIndex={0}
            aria-label="Settings to copy"
            className="bg-page mt-3 overflow-x-auto rounded-lg p-3 text-xs"
          >
            {created.config}
          </pre>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <button type="button" className="btn btn-quiet" onClick={() => copy(created.config)}>
              {copied ? "Copied" : "Copy"}
            </button>
            <p className="text-muted text-sm">
              Copy it now, because it won&apos;t be shown again. Anyone who has it can order as you.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
