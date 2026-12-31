"use client";

import { useEffect, useRef, useState } from "react";

export type UssdScreen = { type: "CON" | "END"; message: string };
export type LogEntry = { id: number; input: string; screen: UssdScreen; secret: boolean };

/** True when a screen asks for a PIN, not when a menu merely offers "Change PIN". */
export function asksForPin(message: string): boolean {
  return message.split("\n").some((line) => !/^\d+\. /.test(line) && /\bPIN\b/.test(line));
}

const FAILED = "Connection problem or invalid MMI code.";

/** One phone's side of a USSD session, talking to the same engine as a real gateway. */
export function useUssd({ phoneNumber, accessKey }: { phoneNumber: string; accessKey: string | null }) {
  const [screen, setScreen] = useState<UssdScreen | null>(null);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [lastRef, setLastRef] = useState<string | null>(null);
  const session = useRef<{ id: string; phoneNumber: string } | null>(null);
  const logId = useRef(0);

  // Wake the server while the caller is still typing, so the first dial isn't the slow one.
  useEffect(() => {
    void fetch("/api/simulator", { cache: "no-store" }).catch(() => undefined);
  }, []);

  async function send(text: string) {
    const current = session.current;
    if (!current) return;
    setBusy(true);
    let next: UssdScreen;
    try {
      const res = await fetch("/api/simulator", {
        method: "POST",
        headers: { "content-type": "application/json", ...(accessKey === null ? {} : { "x-simulator-key": accessKey }) },
        body: JSON.stringify({ sessionId: current.id, phoneNumber: current.phoneNumber, input: text }),
      });
      if (res.ok) next = (await res.json()) as UssdScreen;
      else if (res.status === 401) next = { type: "END", message: "This access key does not work for this number." };
      else if (res.status === 404) next = { type: "END", message: "The demo phone is turned off on this server." };
      else next = { type: "END", message: FAILED };
    } catch {
      next = { type: "END", message: FAILED };
    }
    const ref = next.message.match(/Ref: ([0-9a-f]{64})/)?.[1];
    if (ref) setLastRef(ref);
    // The caller hung up while this was on its way: keep the payment link, drop the screen.
    if (session.current !== current) return;
    // Never echo a PIN into the log: mask replies to screens that asked for one.
    const secret = asksForPin(screen?.message ?? "") && text !== "";
    setScreen(next);
    setLog((l) => [{ id: ++logId.current, input: text, screen: next, secret }, ...l].slice(0, 30));
    setBusy(false);
  }

  return {
    screen,
    busy,
    log,
    lastRef,
    dial() {
      if (session.current) return;
      session.current = { id: crypto.randomUUID(), phoneNumber };
      setLog([]);
      void send("");
    },
    reply(text: string) {
      if (!busy && screen?.type === "CON") void send(text);
    },
    hangUp() {
      session.current = null;
      setScreen(null);
      setBusy(false);
    },
  };
}

export type Ussd = ReturnType<typeof useUssd>;
