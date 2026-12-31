"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { Dialler, IphoneFrame } from "./iphone";
import { useUssd } from "./use-ussd";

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

export function Simulator({ serviceCode, network, needsKey }: { serviceCode: string; network: string; needsKey: boolean }) {
  const testnet = network === "testnet";
  const demoNumbers = useDemoNumbers(testnet);
  const [accessKey, setAccessKey] = useState("");
  const [local, setLocal] = useState("");
  const [funding, setFunding] = useState<{ busy: boolean; message: string | null }>({ busy: false, message: null });
  const digits = local.replace(/\D/g, "").replace(/^0/, "");
  const phoneNumber = `${DIAL}${digits}`;
  const canDial = digits.length >= 6;
  const explorer = network === "public" ? "public" : "testnet";
  const ussd = useUssd({ phoneNumber, accessKey: needsKey ? accessKey.trim() : null });
  const { lastRef, log } = ussd;
  const inSession = ussd.busy || ussd.screen !== null;
  const notReady = needsKey && !accessKey.trim()
    ? "This phone is locked. Enter the access key first."
    : canDial
      ? null
      : testnet
        ? "Choose who is dialling first."
        : "Enter this phone's number first.";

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
    <div className="grid items-start gap-x-14 gap-y-6 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:grid-rows-[auto_auto_auto_1fr] lg:gap-y-8">
      {/* Who is dialling. First on phones, so the buttons sit right above the demo phone. */}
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
        {!testnet && (
          <label className="mt-4 block">
            <span className="text-sm text-mute">This phone&apos;s number</span>
            <input
              inputMode="tel"
              autoComplete="off"
              placeholder="0803 123 4567"
              value={local}
              disabled={inSession}
              onChange={(e) => setLocal(e.target.value.slice(0, 20))}
              className="mt-1 block w-full max-w-sm rounded-xl border border-line bg-panel px-4 py-3 font-mono outline-none focus-visible:border-ink disabled:opacity-50"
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

      {/* Phone */}
      <div className="lg:col-start-1 lg:row-span-4 lg:row-start-1">
        <IphoneFrame carrier={testnet ? "Test money" : "Real money"}>
          <Dialler
            serviceCode={serviceCode}
            ussd={ussd}
            notReady={notReady}
            explorer={explorer}
            footer={<p className="pb-1 text-center text-[12px] text-white/45">Sauki demo phone</p>}
          />
        </IphoneFrame>
        <p className="mt-4 text-center text-sm text-mute lg:hidden">
          On your own phone?{" "}
          <Link href="/phone" className="text-ink underline underline-offset-4">Open it full screen</Link>
        </p>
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
                <li>Choose a person, enter <b className="text-ink">{serviceCode}</b> on the phone and press the green button. Then press <b className="text-ink">1</b> to create an account with their PIN.</li>
                <li>Do the same for the second person.</li>
                <li>Choose the first person and press <b className="text-ink">Get test funds</b>.</li>
                <li>Dial as the first person: <b className="text-ink">2</b> to log in, then <b className="text-ink">2 Send money</b> to the second person&apos;s number.</li>
                <li>Dial as the second person and check the balance and history.</li>
                <li>Now send money to <b className="text-ink">a number that isn&apos;t on Sauki</b>. It waits on Stellar for its owner: type that number in the box above, dial, and create the account to receive it.</li>
              </ol>

            </>
          ) : (
            <ol className="mt-4 list-decimal space-y-2 pl-5 text-mute marker:font-semibold marker:text-ink">
              <li>Type an invited number above, enter <b className="text-ink">{serviceCode}</b> on the phone and press the green button.</li>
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
