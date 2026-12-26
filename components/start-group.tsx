"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, asFailure } from "@/lib/http/client";

export function StartGroup({ restaurantId }: { restaurantId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function start() {
    setBusy(true);
    setMessage("");
    try {
      const { code } = await api<{ code: string }>("/api/groups", "POST", { restaurantId });
      router.push(`/group/${code}`);
    } catch (error) {
      setMessage(asFailure(error).message);
      setBusy(false);
    }
  }

  return (
    <div className="mt-4">
      <button type="button" className="btn btn-quiet" disabled={busy} onClick={start}>
        {busy ? "Starting…" : "Order with friends"}
      </button>
      {message && (
        <p role="alert" className="text-chilli mt-2 text-sm">
          {message}
        </p>
      )}
    </div>
  );
}
