"use client";

import { useRef, useState, useSyncExternalStore } from "react";

/** The parts of the browser's speech recognition used here. TypeScript has no types for it. */
type Recognition = {
  lang: string;
  interimResults: boolean;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

function recognitionClass() {
  const speech = window as SpeechWindow;
  return speech.SpeechRecognition ?? speech.webkitSpeechRecognition;
}

const never = () => () => undefined;

type Props = {
  disabled: boolean;
  onText: (text: string) => void;
  onProblem: (text: string) => void;
};

/**
 * Turns speech into text in the message box. It doesn't send by itself: a misheard "yes" must
 * not place an order. Browsers without speech recognition don't show the button.
 */
export function VoiceButton({ disabled, onText, onProblem }: Props) {
  const supported = useSyncExternalStore(
    never,
    () => recognitionClass() !== undefined,
    () => false,
  );
  const [listening, setListening] = useState(false);
  const recognition = useRef<Recognition | null>(null);
  if (!supported) return null;

  function toggle() {
    if (listening) {
      recognition.current?.stop();
      return;
    }
    const Speech = recognitionClass();
    if (!Speech) return;
    window.speechSynthesis?.cancel();
    const session = new Speech();
    session.lang = "en-IN";
    session.interimResults = true;
    session.onresult = ({ results }) =>
      onText(Array.from(results, (result) => result[0].transcript).join(" "));
    session.onerror = ({ error }) => {
      if (error === "aborted") return;
      onProblem(
        error === "not-allowed"
          ? "Allow the microphone in your browser to speak to Genie."
          : "Genie didn't catch that. Try again, or type it.",
      );
    };
    session.onend = () => setListening(false);
    recognition.current = session;
    session.start();
    setListening(true);
  }

  return (
    <button
      type="button"
      className={`btn min-h-11 px-3 ${listening ? "btn-danger" : "btn-quiet"}`}
      aria-pressed={listening}
      aria-label={listening ? "Stop listening" : "Speak to Genie"}
      title={listening ? "Stop listening" : "Speak to Genie"}
      disabled={disabled}
      onClick={toggle}
    >
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        className={`size-5 ${listening ? "motion-safe:animate-pulse" : ""}`}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
      </svg>
    </button>
  );
}

/** Reads a reply aloud, for someone who asked by voice. */
export function speak(text: string) {
  if (!("speechSynthesis" in window) || !text.trim()) return;
  const speech = new SpeechSynthesisUtterance(text.replaceAll("**", "").replaceAll("₹", "rupees "));
  speech.lang = /\p{Script=Devanagari}/u.test(text) ? "hi-IN" : "en-IN";
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(speech);
}
