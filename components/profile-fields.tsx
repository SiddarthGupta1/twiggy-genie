"use client";

import { useState } from "react";
import { ALLERGEN_LABELS, DIET_LABELS } from "@/lib/format";
import { CITIES } from "@/lib/geo/cities";
import type { ApiIssue } from "@/lib/http/api";
import type { ProfileDraft } from "./profile-draft";

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="text-chilli mt-1 text-sm">
      {message}
    </p>
  );
}

type Props = {
  draft: ProfileDraft;
  onChange: (draft: ProfileDraft) => void;
  /** Field name to error message. */
  errorFor: (field: string) => ApiIssue["message"] | undefined;
};

/** Diet, allergens, delivery address and budget. Used at sign-up and on the profile page. */
export function ProfileFields({ draft, onChange, errorFor }: Props) {
  const [locating, setLocating] = useState(false);
  const [locationNote, setLocationNote] = useState("");
  const set = (change: Partial<ProfileDraft>) => onChange({ ...draft, ...change });

  function useMyLocation() {
    setLocating(true);
    setLocationNote("");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        set({ location: { lat: coords.latitude, lng: coords.longitude } });
        setLocating(false);
      },
      () => {
        setLocationNote("Your browser didn't share a location. Times will use the city centre.");
        setLocating(false);
      },
      { timeout: 10_000 },
    );
  }

  return (
    <>
      <fieldset>
        <legend className="label">What do you eat?</legend>
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(DIET_LABELS).map(([value, label]) => (
            <label key={value} className="choice">
              <input
                type="radio"
                name="diet"
                value={value}
                required
                checked={draft.diet === value}
                onChange={() => set({ diet: value })}
              />
              {label}
            </label>
          ))}
        </div>
        <FieldError id="diet-error" message={errorFor("diet")} />
      </fieldset>

      <fieldset>
        <legend className="label">Any allergies?</legend>
        <p className="text-muted mb-2 text-sm">
          Dishes with these can&apos;t be added to your cart.
        </p>
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(ALLERGEN_LABELS).map(([value, label]) => (
            <label key={value} className="choice">
              <input
                type="checkbox"
                name="allergens"
                value={value}
                checked={draft.allergens.includes(value)}
                onChange={(e) =>
                  set({
                    allergens: e.target.checked
                      ? [...draft.allergens, value]
                      : draft.allergens.filter((a) => a !== value),
                  })
                }
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <label className="label" htmlFor="city">
          City
        </label>
        <select
          id="city"
          className="input"
          required
          value={draft.city}
          onChange={(e) => set({ city: e.target.value, location: null })}
        >
          <option value="" disabled>
            Choose a city
          </option>
          {CITIES.map((c) => (
            <option key={c.name}>{c.name}</option>
          ))}
        </select>
        <FieldError id="city-error" message={errorFor("city")} />
      </div>

      <div>
        <label className="label" htmlFor="address">
          Delivery address
        </label>
        <input
          id="address"
          className="input"
          required
          autoComplete="street-address"
          value={draft.address}
          aria-describedby="address-error location-note"
          onChange={(e) => set({ address: e.target.value })}
        />
        <FieldError id="address-error" message={errorFor("address")} />
        <p id="location-note" className="text-muted mt-2 text-sm" aria-live="polite">
          {draft.location
            ? "Delivery times use your shared location. "
            : locationNote || "Delivery times are measured from the city centre. "}
          {draft.location ? (
            <button type="button" className="link" onClick={() => set({ location: null })}>
              Stop using it
            </button>
          ) : (
            <button type="button" className="link" disabled={locating} onClick={useMyLocation}>
              {locating ? "Finding you…" : "Use my location"}
            </button>
          )}
        </p>
        <FieldError id="location-error" message={errorFor("location")} />
      </div>

      <div>
        <label className="label" htmlFor="budget">
          Budget per order, in rupees (optional)
        </label>
        <input
          id="budget"
          className="input"
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          value={draft.budget ?? ""}
          aria-describedby="budget-note"
          onChange={(e) => set({ budget: e.target.value === "" ? null : Number(e.target.value) })}
        />
        <p id="budget-note" className="text-muted mt-1 text-sm">
          We&apos;ll ask you again before placing anything above this.
        </p>
        <FieldError id="budget-error" message={errorFor("budget")} />
      </div>
    </>
  );
}
