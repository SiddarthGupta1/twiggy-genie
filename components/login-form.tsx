"use client";

import { useState, type FormEvent } from "react";
import { api, asFailure, reloadInto } from "@/lib/http/client";

/** `next` is where to go afterwards, if they were on their way somewhere. */
export function LoginForm({ next = "/restaurants" }: { next?: string }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      await api("/api/auth/login", "POST", {
        email: form.get("email"),
        password: form.get("password"),
      });
      reloadInto(next);
    } catch (error) {
      setMessage(asFailure(error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card grid gap-5 p-5 sm:p-6">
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
          autoComplete="current-password"
        />
      </div>
      {message && (
        <p role="alert" className="bg-chilli-soft text-chilli rounded-lg p-3 text-sm">
          {message}
        </p>
      )}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? "Logging in…" : "Log in"}
      </button>
    </form>
  );
}
