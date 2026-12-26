"use client";

import { useState, type FormEvent } from "react";
import { api, asFailure, reloadInto, type ApiFailure } from "@/lib/http/client";
import { EMPTY_DRAFT } from "./profile-draft";
import { FieldError, ProfileFields } from "./profile-fields";

/** `next` is where to go afterwards, if they were on their way somewhere. */
export function SignupForm({ next = "/restaurants" }: { next?: string }) {
  const [profile, setProfile] = useState(EMPTY_DRAFT);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [busy, setBusy] = useState(false);
  const errorFor = (field: string) => failure?.issues.find((i) => i.field === field)?.message;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setFailure(null);
    try {
      await api("/api/auth/signup", "POST", {
        name: form.get("name"),
        email: form.get("email"),
        password: form.get("password"),
        profile,
      });
      reloadInto(next);
    } catch (error) {
      setFailure(asFailure(error));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card grid gap-5 p-5 sm:p-6">
      <div>
        <label className="label" htmlFor="name">
          Name
        </label>
        <input
          id="name"
          name="name"
          className="input"
          required
          maxLength={80}
          autoComplete="name"
        />
        <FieldError id="name-error" message={errorFor("name")} />
      </div>
      <div>
        <label className="label" htmlFor="email">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          className="input"
          required
          autoComplete="email"
        />
        <FieldError id="email-error" message={errorFor("email")} />
      </div>
      <div>
        <label className="label" htmlFor="password">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          className="input"
          required
          minLength={8}
          autoComplete="new-password"
          aria-describedby="password-note"
        />
        <p id="password-note" className="text-muted mt-1 text-sm">
          At least 8 characters.
        </p>
        <FieldError id="password-error" message={errorFor("password")} />
      </div>
      <ProfileFields
        draft={profile}
        onChange={setProfile}
        errorFor={(field) => errorFor(`profile.${field}`)}
      />
      {failure && (
        <p role="alert" className="bg-chilli-soft text-chilli rounded-lg p-3 text-sm">
          {failure.message}
        </p>
      )}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? "Creating your account…" : "Create account"}
      </button>
    </form>
  );
}
