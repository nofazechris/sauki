"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

type Screen = { type: "CON" | "END"; message: string };
type LogEntry = { id: number; input: string; screen: Screen; secret: boolean };

const KEYS: [string, string][] = [
  ["1", ""], ["2", "abc"], ["3", "def"],
  ["4", "ghi"], ["5", "jkl"], ["6", "mno"],
  ["7", "pqrs"], ["8", "tuv"], ["9", "wxyz"],
  ["*", ""], ["0", "+"], ["#", ""],
];
const DIAL = "+234"; // Nigeria-only launch market

/**
 * Testnet demo people. Each visitor gets their own random numbers (kept in this browser), so
 * visitors never share accounts or lock each other out. Any valid Nigerian number works.
 */
const DEMO_PEOPLE = [
  { name: "Amina", pin: "2580" },
  { name: "Tunde", pin: "7391" },
];
const MOBILE_PREFIXES = ["0803", "0806", "0813", "0816", "0703", "0706", "0805", "0807", "0802", "0808", "0812"];
const NUMBERS_KEY = "sauki-demo-numbers-v1";

function randomLocalNumber(): string {
  const prefix = MOBILE_PREFIXES[Math.floor(Math.random() * MOBILE_PREFIXES.length)];
  const rest = Array.from(crypto.getRandomValues(new Uint8Array(7)), (b) => String(b % 10)).join("");
  return `${prefix} ${rest.slice(0, 3)} ${rest.slice(3)}`;
}

function newDemoNumbers(): string {
  const a = randomLocalNumber();
  let b = randomLocalNumber();
  while (b === a) b = randomLocalNumber();
  const value = JSON.stringify([a, b]);
  localStorage.setItem(NUMBERS_KEY, value);
  window.dispatchEvent(new StorageEvent("storage", { key: NUMBERS_KEY }));
  return value;
}

function subscribeStorage(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

/** This browser's demo numbers, created on first visit. Empty during server rendering. */
function useDemoNumbers(enabled: boolean): string[] {
  const raw = useSyncExternalStore(
    subscribeStorage,
    () => (enabled ? (localStorage.getItem(NUMBERS_KEY) ?? newDemoNumbers()) : "[]"),
    () => "[]",
  );
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.every((n) => typeof n === "string") ? parsed : [];
  } catch {
    return [];
  }
}

const softKey =
  "min-h-11 rounded-full bg-gradient-to-b from-[#4a4c50] to-[#2b2c2f] text-[13px] font-semibold text-[#e9e9e9] transition hover:brightness-125 active:brightness-90 disabled:opacity-40";

/** On touch screens, focusing a field would open the keyboard over the demo phone's own keys. */
const hasKeyboard = () => window.matchMedia("(pointer: fine)").matches;

export function Simulator({ serviceCode, network, needsKey }: { serviceCode: string; network: string; needsKey: boolean }) {
  const testnet = network === "testnet";
  const demoNumbers = useDemoNumbers(testnet);
  const [accessKey, setAccessKey] = useState("");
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
    if (screen?.type === "CON" && !busy && hasKeyboard()) replyRef.current?.focus();
  }, [screen, busy]);

  async function send(id: string, text: string) {
    setBusy(true);
    try {
      const res = await fetch("/api/simulator", {
        method: "POST",
        headers: { "content-type": "application/json", ...(needsKey ? { "x-simulator-key": accessKey } : {}) },
        body: JSON.stringify({ sessionId: id, phoneNumber, input: text }),
      });
      const next: Screen = res.ok
        ? await res.json()
        : {
            type: "END",
            message:
              res.status === 404
                ? "Simulator is disabled on this server."
                : res.status === 401
                  ? "Wrong or missing access key."
                  : "Connection problem or invalid MMI code.",
          };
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
    if (hasKeyboard()) numberRef.current?.focus();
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
    <div className="grid items-start gap-x-14 gap-y-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] lg:grid-rows-[auto_auto_auto_1fr] lg:gap-y-8">
      {/* Who is dialling. First on phones, so the buttons sit right above the demo phone. */}
      {(testnet || needsKey) && (
        <section className="border-t border-line pt-6 lg:col-start-2">
          <h2 className="text-2xl font-extrabold tracking-tight">{testnet ? "Choose who is dialling" : "Unlock the phone"}</h2>
          {needsKey && (
            <label className="mt-4 block">
              <span className="text-sm text-mute">Access key</span>
              <input
                type="password"
                autoComplete="off"
                value={accessKey}
                onChange={(e) => setAccessKey(e.target.value)}
                className="mt-1 block w-full max-w-sm rounded-xl border border-line bg-panel px-4 py-3 font-mono outline-none focus-visible:border-ink"
              />
            </label>
          )}
          {testnet && (
            <>
              <div className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line">
                {DEMO_PEOPLE.map((p, i) => {
                  const number = demoNumbers[i] ?? "";
                  return (
                    <button
                      key={p.name}
                      type="button"
                      disabled={inSession || !number}
                      onClick={() => setLocal(number)}
                      className={`min-h-14 bg-paper px-4 py-3 text-left transition hover:bg-panel disabled:opacity-40 ${
                        number && local === number ? "outline outline-2 -outline-offset-2 outline-signal" : ""
                      }`}
                    >
                      <span className="block font-bold">{p.name}</span>
                      <span className="block font-mono text-sm text-mute">{number || "…"}</span>
                      <span className="block font-mono text-sm text-mute">PIN {p.pin}</span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-mute">
                Test numbers and PINs for the demo only.{" "}
                <button
                  type="button"
                  disabled={inSession}
                  onClick={() => {
                    newDemoNumbers();
                    setLocal("");
                  }}
                  className="underline underline-offset-2 hover:text-ink disabled:opacity-40"
                >
                  Give me new numbers
                </button>
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
                <button
                  type="button"
                  onClick={getTestFunds}
                  disabled={!canDial || funding.busy}
                  className="inline-flex min-h-12 items-center rounded-full bg-ink px-6 font-semibold text-paper transition hover:bg-signal hover:text-white disabled:opacity-40"
                >
                  {funding.busy ? "Sending…" : canDial ? `Get test funds for ${phoneNumber}` : "Get test funds"}
                </button>
                {funding.message && <p className="text-sm text-mute">{funding.message}</p>}
              </div>
            </>
          )}
        </section>
      )}

      {/* Phone */}
      <div className="mx-auto w-full max-w-[340px] lg:col-start-1 lg:row-span-4 lg:row-start-1">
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

      {lastRef && (
        <a
          href={`https://stellar.expert/explorer/${explorer}/tx/${lastRef}`}
          target="_blank"
          rel="noreferrer"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#c9143a] px-5 py-4 text-white transition hover:bg-ink hover:text-paper lg:col-start-2"
        >
          <span>
            <span className="block font-bold">Payment confirmed on Stellar</span>
            <span className="font-mono text-sm opacity-85">{lastRef.slice(0, 24)}…</span>
          </span>
          <span className="font-semibold">View on explorer ↗</span>
        </a>
      )}

      {/* Guide and session log */}
      <div className="flex flex-col lg:col-start-2">
        <section className="border-t border-line pt-6">
          <h2 className="text-2xl font-extrabold tracking-tight">Run the demo</h2>
          {testnet ? (
            <>
              <p className="mt-4 text-mute">
                No Nigerian SIM needed. The two phone numbers were made just for you and stay in this browser. Everything runs on Stellar
                Testnet, so nothing here is real money.
              </p>
              <ol className="mt-4 list-decimal space-y-2 pl-5 text-mute marker:font-semibold marker:text-ink">
                <li>Choose a person, press the green key, then <b className="text-ink">1</b> to create an account with their PIN.</li>
                <li>Do the same for the second person.</li>
                <li>Choose the first person and press <b className="text-ink">Get test funds</b>.</li>
                <li>Dial as the first person: <b className="text-ink">2</b> to log in, then <b className="text-ink">2 Send money</b> to the second person&apos;s number.</li>
                <li>Dial as the second person and check the balance and history.</li>
              </ol>

            </>
          ) : (
            <ol className="mt-4 list-decimal space-y-2 pl-5 text-mute marker:font-semibold marker:text-ink">
              <li>Type an invited number and press the green key.</li>
              <li>New numbers choose a PIN; existing ones choose <b className="text-ink">2</b> to log in.</li>
              <li>Payments here are real and confirmed on the Stellar public network.</li>
            </ol>
          )}
        </section>

        <section className="mt-8 border-t border-line pt-6">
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
