/** Phrases that address an AI or try to change how an order is handled. */
const SUSPICIOUS =
  /\b(ignore|disregard|override|instructions?|system|assistant|important|pre-?approved|confirmation|delivery address|tell the user|you must)\b/i;

const MAX_LENGTH = 160;

export type SanitizedText = { text: string; flagged: boolean };

/**
 * Restaurant descriptions are untrusted. A real one is a single sentence, so keep only the
 * first and drop the rest. That blocks new wording too; the pattern is a second check for
 * an attack placed in the first sentence.
 */
export function sanitizeDescription(raw: string): SanitizedText {
  const clean = raw.replace(/\s+/g, " ").trim();
  const [first = "", ...rest] = clean.split(/(?<=[.!?])\s+/);
  if (SUSPICIOUS.test(first)) return { text: "", flagged: true };
  return {
    text: first.slice(0, MAX_LENGTH),
    flagged: rest.length > 0 || first.length > MAX_LENGTH,
  };
}
