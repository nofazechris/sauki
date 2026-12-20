"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { FeaturePhone, MAIN_MENU, type PhoneScreen } from "./feature-phone";

interface Frame {
  screen: PhoneScreen;
  pressed?: string;
  ms: number;
}

/** Types `text` one key at a time onto a screen. `show` hides the digits, as the PIN screen does. */
function typing(text: string, at: (typed: string) => PhoneScreen, show: (typed: string) => string = (t) => t): Frame[] {
  return [...text].map((key, i) => ({ screen: at(show(text.slice(0, i + 1))), pressed: key, ms: 190 }));
}

function choose(screen: PhoneScreen, key: string): Frame[] {
  return [
    { screen, ms: 1300 },
    { screen, pressed: key, ms: 320 },
  ];
}

/** One payment, with the same wording as the real menus. It is a picture: nothing is sent. */
function story(code: string): Frame[] {
  const ask = (...lines: string[]) => (input: string): PhoneScreen => ({ lines, input });
  const number = ask("Enter the recipient's", "phone number:", "0. Back");
  const amount = ask("Enter amount of USDC", "to send:", "0. Back");
  const pin = ask("Enter your PIN to", "confirm:");
  return [
    { screen: { lines: [], dialling: "" }, ms: 500 },
    ...typing(code, (dialling) => ({ lines: [], dialling })),
    { screen: { lines: [], dialling: code }, ms: 700 },
    ...choose(MAIN_MENU, "2"),
    ...choose({ lines: ["Send money", "1. To phone number", "2. To Stellar wallet", "   address", "0. Back"], selected: 1 }, "1"),
    { screen: number(""), ms: 500 },
    ...typing("08031239876", number),
    { screen: number("08031239876"), ms: 500 },
    ...choose({ lines: ["Choose what to send:", "1. USDC", "2. XLM", "0. Back"], selected: 1 }, "1"),
    { screen: amount(""), ms: 400 },
    ...typing("10", amount),
    { screen: amount("10"), ms: 500 },
    ...choose(
      { lines: ["Confirm payment", "Send 10.00 USDC", "To +234 *** *** 9876", "Network fee:", "0.00001 XLM (max 0.005)", "1. Confirm", "2. Cancel"], selected: 5 },
      "1",
    ),
    { screen: pin(""), ms: 400 },
    ...typing("5937", pin, (t) => "*".repeat(t.length)),
    { screen: pin("****"), ms: 600 },
    { screen: { lines: ["Payment successful.", "10.00 USDC to", "+234 *** *** 9876", "Ref: 36a1de2c777b9b7e..."] }, ms: 4200 },
  ];
}

const REDUCED = "(prefers-reduced-motion: reduce)";
const watchMotion = (onChange: () => void) => {
  const query = window.matchMedia(REDUCED);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

/** The hero phone, playing one payment on a loop. Still for visitors who ask for less motion. */
export function DiallingPhone({ code, className = "" }: { code: string; className?: string }) {
  const [frames] = useState(() => story(code));
  const [index, setIndex] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const still = useSyncExternalStore(watchMotion, () => window.matchMedia(REDUCED).matches, () => true);
  const frame = index === null ? null : frames[index];

  useEffect(() => {
    if (paused || still) return;
    // The first paint is the main menu, so the page makes sense before any script runs.
    const timer = setTimeout(() => setIndex((i) => (i === null ? 0 : (i + 1) % frames.length)), frame?.ms ?? 1600);
    return () => clearTimeout(timer);
  }, [frame, frames, paused, still, index]);

  return (
    <div className={className}>
      <FeaturePhone className="h-auto w-full drop-shadow-[0_40px_60px_rgba(0,0,0,0.65)]" screen={frame?.screen ?? MAIN_MENU} pressed={frame?.pressed} />
      {!still && (
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          className="mx-auto mt-5 flex min-h-11 items-center gap-2 px-4 text-sm text-mute transition hover:text-ink"
        >
          <svg viewBox="0 0 12 12" className="h-3 w-3" fill="currentColor" aria-hidden>
            {paused ? <path d="M2 1l9 5-9 5z" /> : <path d="M2 1h3v10H2zM7 1h3v10H7z" />}
          </svg>
          {paused ? "Play the example" : "Pause the example"}
        </button>
      )}
    </div>
  );
}
