"use client";

import { useEffect, useRef, useState } from "react";

type Screen = { type: "CON" | "END"; message: string };
type LogEntry = { id: number; input: string; screen: Screen; secret: boolean };

const KEYS: [string, string][] = [
  ["1", ""], ["2", "abc"], ["3", "def"],
  ["4", "ghi"], ["5", "jkl"], ["6", "mno"],
  ["7", "pqrs"], ["8", "tuv"], ["9", "wxyz"],
  ["*", ""], ["0", "+"], ["#", ""],
];
const DIAL = "+234"; // Nigeria-only launch market

/** Suggested numbers for a two-person demo (test data); any valid Nigerian number works. */
const DEMO_NUMBERS = [
  { name: "Amina", local: "0803 123 4567", pin: "2580" },
  { name: "Tunde", local: "0812 123 9876", pin: "7391" },
];

const softKey =
  "min-h-11 rounded-full bg-gradient-to-b from-[#4a4c50] to-[#2b2c2f] text-[13px] font-semibold text-[#e9e9e9] transition hover:brightness-125 active:brightness-90 disabled:opacity-40";

export function Simulator({ serviceCode, network }: { serviceCode: string; network: string }) {
  const [local, setLocal] = useState("");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [screen, setScreen] = useState<Screen | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [funding, setFunding] = useState<{ busy: boolean; message: string | null }>({ busy: false, message: null });
  const [lastRef, setLastRef] = useState<string | null>(null);
  const replyRef = useRef<HTMLInputElement>(null);
  const numberRef = useRef<HTMLInputElement>(null);
  const logId = useRef(0);

  const digits = local.replace(/\D/g, "").replace(/^0/, "");
  const phoneNumber = `${DIAL}${digits}`;
  const canDial = digits.length >= 6;
  const explorer = network === "public" ? "public" : "testnet";
  const inSession = screen !== null;

  useEffect(() => {
    if (screen?.type === "CON" && !busy) replyRef.current?.focus();
  }, [screen, busy]);

  async function send(id: string, text: string) {
    setBusy(true);
    try {
      const res = await fetch("/api/simulator", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId: id, phoneNumber, input: text }),
      });
      const next: Screen = res.ok
        ? await res.json()
        : { type: "END", message: res.status === 404 ? "Simulator is disabled on this server." : "Connection problem or invalid MMI code." };
      // Never echo a PIN into the log: mask replies to screens that asked for one.
      const secret = /\bPIN\b/.test(screen?.message ?? "") && text !== "";
      const ref = next.message.match(/Ref: ([0-9a-f]{64})/)?.[1];
      if (ref) setLastRef(ref);
      setScreen(next);
      setLog((l) => [{ id: ++logId.current, input: text, screen: next, secret }, ...l].slice(0, 30));
    } catch {
      setScreen({ type: "END", message: "Connection problem or invalid MMI code." });
    } finally {
      setBusy(false);
      setInput("");
    }
  }

  function call() {
    if (inSession) return reply();
    if (!canDial || busy) return;
    const id = crypto.randomUUID();
    setSessionId(id);
    setLog([]);
    void send(id, "");
  }

  function reply() {
    if (!sessionId || busy || screen?.type !== "CON") return;
    void send(sessionId, input);
  }

  function hangUp() {
    setSessionId(null);
    setScreen(null);
    setInput("");
    numberRef.current?.focus();
  }

  function press(key: string) {
    if (screen?.type === "CON") setInput((v) => (v + key).slice(0, 64));
    else if (!screen) setLocal((v) => (v + key).replace(/[^\d]/g, "").slice(0, 15));
  }

  function backspace() {
    if (screen?.type === "CON") setInput((v) => v.slice(0, -1));
    else if (!screen) setLocal((v) => v.replace(/\D/g, "").slice(0, -1));
  }

  async function getTestFunds() {
    if (!canDial || funding.busy) return;
    setFunding({ busy: true, message: `Sending test funds to ${phoneNumber}…` });
    try {
      const res = await fetch("/api/simulator/fund", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ phoneNumber }),
      });
      const data = (await res.json().catch(() => ({}))) as { xlm?: string; usdc?: string | null; error?: string };
      setFunding({
        busy: false,
        message: res.ok
          ? `${phoneNumber} received ${data.xlm} XLM${data.usdc ? ` and ${data.usdc} USDC` : ""} from an external Testnet wallet.`
          : (data.error ?? "Could not send test funds."),
      });
    } catch {
      setFunding({ busy: false, message: "Could not reach the server." });
    }
  }

  return (
    <div className="grid items-start gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
      {/* Phone */}
      <div className="mx-auto w-full max-w-[340px]">
        <div className="relative rounded-[3rem] bg-gradient-to-r from-[#3a3c3f] to-[#17181a] p-5 pb-6 shadow-[inset_4px_0_0_rgb(255_255_255/0.08),inset_-14px_0_0_rgb(0_0_0/0.35),0_30px_40px_-20px_rgb(0_0_0/0.45)]">
          <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-[#0a0a0b]" />

          {/* LCD */}
          <div className="rounded-xl bg-[#0a0a0b] p-2.5">
            <div className="flex h-[250px] flex-col rounded bg-gradient-to-br from-[#d9e3cf] to-[#b9c7a8] px-3 py-2 font-mono text-[13px] leading-snug text-[#1c2414]">
              <div className="flex justify-between text-[10.5px] opacity-65">
                <span>{network === "testnet" ? "Testnet Mobile" : "Mobile"}</span>
                <span aria-hidden>▂▄▆</span>
              </div>

              {!inSession ? (
                <div className="flex flex-1 flex-col justify-center">
                  <label htmlFor="sim-number" className="text-[11px] opacity-70">
                    SIM number
                  </label>
                  <div className="mt-1 flex items-baseline gap-1.5 border-b-2 border-[#1c2414]/60 pb-1">
                    <span>{DIAL}</span>
                    <input
                      id="sim-number"
                      ref={numberRef}
                      inputMode="tel"
                      autoComplete="off"
                      className="w-full bg-transparent text-[16px] outline-none placeholder:text-[#1c2414]/40 focus-visible:outline-none"
                      placeholder="803 123 4567"
                      value={local}
                      onChange={(e) => setLocal(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && call()}
                    />
                  </div>
                  <p className="mt-5 text-center text-[26px] font-semibold tracking-wide">{serviceCode}</p>
                  <p className="mt-2 text-center text-[11px] opacity-70">{canDial ? "Press the green key to dial" : "Enter a number"}</p>
                </div>
              ) : (
                <div className="flex min-h-0 flex-1 flex-col" role="dialog" aria-label="USSD message">
                  <p aria-live="polite" className="mt-1 min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap break-words">
                    {busy ? "USSD code running..." : screen.message}
                  </p>
                  {screen.type === "CON" && !busy && (
                    <input
                      ref={replyRef}
                      aria-label="Reply"
                      autoComplete="off"
                      className="mt-1 w-full border-b-2 border-[#1c2414]/60 bg-transparent py-0.5 text-[16px] outline-none focus-visible:border-[#1c2414] focus-visible:outline-none"
                      value={input}
                      maxLength={64}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && reply()}
                    />
                  )}
                  <div className="mt-1.5 flex justify-between text-[11px] font-semibold">
                    <span>{screen.type === "CON" ? "Send" : "OK"}</span>
                    <span>{screen.type === "CON" ? "Cancel" : ""}</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Soft keys, call and end */}
          <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2.5">
            <button type="button" className={softKey} disabled={busy} onClick={() => (screen?.type === "END" ? hangUp() : call())}>
              {inSession ? (screen?.type === "END" ? "OK" : "Send") : "Dial"}
            </button>
            <button type="button" aria-label="Delete" className={`${softKey} w-14`} onClick={backspace} disabled={busy}>
              ⌫
            </button>
            <button type="button" className={softKey} disabled={!inSession || busy} onClick={hangUp}>
              Cancel
            </button>
            <button
              type="button"
              aria-label={inSession ? "Send reply" : `Dial ${serviceCode}`}
              onClick={call}
              disabled={busy || (!inSession && !canDial)}
              className={`${softKey} flex items-center justify-center disabled:opacity-40`}
            >
              <span className="h-[3px] w-6 rounded bg-[#7fd18a]" />
            </button>
            <span />
            <button type="button" aria-label="Hang up" onClick={hangUp} className={`${softKey} flex items-center justify-center`}>
              <span className="h-[3px] w-6 rounded bg-signal" />
            </button>
          </div>

          {/* Keypad */}
          <div className="mt-3.5 grid grid-cols-3 gap-2">
            {KEYS.map(([k, letters]) => (
              <button
                key={k}
                type="button"
                onClick={() => press(k)}
                className="flex min-h-11 flex-col items-center justify-center rounded-xl bg-gradient-to-b from-[#4a4c50] to-[#2b2c2f] text-[#f2f2f2] shadow-[inset_0_1px_0_rgb(255_255_255/0.12)] transition hover:brightness-125 active:brightness-90"
              >
                <span className="text-lg font-semibold leading-none">{k}</span>
                {letters && <span className="mt-0.5 text-[9px] leading-none text-[#a9abaf]">{letters}</span>}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Guide, payment link and session log */}
      <div className="flex flex-col">
        <section className="border-t-[6px] border-ink pt-5">
          <h2 className="text-2xl font-extrabold tracking-tight">Run the demo</h2>
          <ol className="mt-4 list-decimal space-y-2 pl-5 text-mute marker:font-semibold marker:text-ink">
            <li>Choose a person below, press the green key, then <b className="text-ink">1</b> to create an account with their PIN.</li>
            <li>Do the same for the second person.</li>
            <li>Choose the first person and press <b className="text-ink">Get test funds</b>.</li>
            <li>Dial as the first person: <b className="text-ink">2</b> to log in, then <b className="text-ink">2 Send money</b> to the second person&apos;s number.</li>
            <li>Dial as the second person and check the balance and history.</li>
          </ol>

          <div className="mt-6 grid gap-px border border-line bg-line sm:grid-cols-2">
            {DEMO_NUMBERS.map((d) => (
              <button
                key={d.local}
                type="button"
                disabled={inSession}
                onClick={() => setLocal(d.local)}
                className={`flex min-h-14 items-center justify-between gap-3 bg-paper px-4 py-3 text-left transition hover:bg-panel disabled:opacity-40 ${
                  local === d.local ? "outline outline-2 -outline-offset-2 outline-signal" : ""
                }`}
              >
                <span className="font-bold">{d.name}</span>
                <span className="font-mono text-sm text-mute">
                  {d.local} · PIN {d.pin}
                </span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-mute">Test numbers and PINs for the demo only.</p>

          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
            <button
              type="button"
              onClick={getTestFunds}
              disabled={!canDial || funding.busy}
              className="inline-flex min-h-12 items-center bg-ink px-5 font-semibold text-paper transition hover:bg-signal disabled:opacity-40"
            >
              {funding.busy ? "Sending…" : canDial ? `Get test funds for ${phoneNumber}` : "Get test funds"}
            </button>
            {funding.message && <p className="text-sm text-mute">{funding.message}</p>}
          </div>
        </section>

        {lastRef && (
          <a
            href={`https://stellar.expert/explorer/${explorer}/tx/${lastRef}`}
            target="_blank"
            rel="noreferrer"
            className="mt-8 flex flex-wrap items-center justify-between gap-3 bg-signal px-5 py-4 text-white transition hover:bg-ink"
          >
            <span>
              <span className="block font-bold">Payment confirmed on Stellar</span>
              <span className="font-mono text-sm opacity-85">{lastRef.slice(0, 24)}…</span>
            </span>
            <span className="font-semibold">View on explorer ↗</span>
          </a>
        )}

        <section className="mt-8 border-t-[6px] border-ink pt-5">
          <h2 className="text-2xl font-extrabold tracking-tight">Session log</h2>
          {log.length === 0 ? (
            <p className="mt-3 text-mute">Each screen of the session appears here, newest first. PINs are masked.</p>
          ) : (
            <ol className="mt-3 max-h-96 overflow-y-auto">
              {log.map((e) => (
                <li key={e.id} className="grid gap-x-6 gap-y-1 border-t border-line py-3 sm:grid-cols-[8rem_minmax(0,1fr)]">
                  <span className="font-mono text-sm text-mute">
                    {e.input === "" ? "dial" : e.secret ? "*".repeat(e.input.length) : e.input} → {e.screen.type}
                  </span>
                  <pre className="whitespace-pre-wrap font-mono text-[13px] leading-snug">{e.screen.message}</pre>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
