"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Preference } from "@/lib/genie/memory";
import { api, asFailure } from "@/lib/http/client";

/** What Genie remembers, so the user can see it and take it back. */
export function MemoryPanel({ preferences }: { preferences: Preference[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function forget(id: string) {
    setBusy(true);
    setMessage("");
    try {
      await api(`/api/preferences/${id}`, "DELETE");
      router.refresh();
    } catch (error) {
      setMessage(asFailure(error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="What Genie remembers" className="card p-4">
      <h2 className="text-lg font-bold">Genie remembers</h2>
      {preferences.length === 0 ? (
        <p className="text-muted mt-1 text-sm">
          Nothing yet. Tell Genie something like “I prefer mild food”.
        </p>
      ) : (
        <ul className="divide-line mt-1 divide-y text-sm">
          {preferences.map(({ id, note }) => (
            <li key={id} className="flex items-center justify-between gap-3 py-2">
              <span>{note}</span>
              <button
                type="button"
                className="link shrink-0"
                aria-label={`Forget: ${note}`}
                disabled={busy}
                onClick={() => forget(id)}
              >
                Forget
              </button>
            </li>
          ))}
        </ul>
      )}
      {message && (
        <p role="alert" className="text-chilli mt-2 text-sm">
          {message}
        </p>
      )}
    </section>
  );
}
