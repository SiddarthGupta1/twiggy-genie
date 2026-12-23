"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { listTokens } from "@/lib/auth/tokens";
import { shortDate } from "@/lib/format";
import { api, asFailure } from "@/lib/http/client";

export function ConnectedApps({ apps }: { apps: Awaited<ReturnType<typeof listTokens>> }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  if (apps.length === 0) return null;

  async function disconnect(id: string) {
    setBusyId(id);
    setMessage("");
    try {
      await api(`/api/tokens/${id}`, "DELETE");
      router.refresh();
    } catch (error) {
      setMessage(asFailure(error).message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="card mt-4 p-5 sm:p-6">
      <h2 className="text-lg font-bold">Connected apps</h2>
      <ul className="divide-line mt-2 divide-y">
        {apps.map((app) => (
          <li key={app.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <span>
              <span className="block font-medium">{app.label}</span>
              <span className="text-muted text-sm">
                Added {shortDate(app.createdAt)}, works until {shortDate(app.expiresAt)}
              </span>
            </span>
            <button
              type="button"
              className="btn btn-quiet"
              aria-label={`Disconnect ${app.label}, added ${shortDate(app.createdAt)}`}
              disabled={busyId !== null}
              onClick={() => disconnect(app.id)}
            >
              {busyId === app.id ? "Disconnecting…" : "Disconnect"}
            </button>
          </li>
        ))}
      </ul>
      {message && (
        <p role="alert" className="text-chilli mt-2 text-sm">
          {message}
        </p>
      )}
    </section>
  );
}
