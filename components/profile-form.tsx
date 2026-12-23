"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, asFailure, type ApiFailure } from "@/lib/http/client";
import { useCart } from "./cart-provider";
import type { ProfileDraft } from "./profile-draft";
import { ProfileFields } from "./profile-fields";

export function ProfileForm({ initial }: { initial: ProfileDraft }) {
  const router = useRouter();
  const { reload } = useCart();
  const [draft, setDraft] = useState(initial);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setStatus("saving");
    setFailure(null);
    try {
      await api("/api/profile", "PUT", draft);
      // The new rules may block something already in the cart.
      await reload();
      router.refresh();
      setStatus("saved");
    } catch (error) {
      setFailure(asFailure(error));
      setStatus("idle");
    }
  }

  return (
    <form onSubmit={submit} className="card grid gap-5 p-5 sm:p-6">
      <ProfileFields
        draft={draft}
        onChange={(next) => {
          setDraft(next);
          setStatus("idle");
        }}
        errorFor={(field) => failure?.issues.find((i) => i.field === field)?.message}
      />
      {failure && (
        <p role="alert" className="bg-chilli-soft text-chilli rounded-lg p-3 text-sm">
          {failure.message}
        </p>
      )}
      <div className="flex items-center gap-4">
        <button type="submit" className="btn btn-primary" disabled={status === "saving"}>
          {status === "saving" ? "Saving…" : "Save changes"}
        </button>
        <p role="status" className="text-leaf text-sm font-medium">
          {status === "saved" && "Changes saved."}
        </p>
      </div>
    </form>
  );
}
