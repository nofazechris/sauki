"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Dialler } from "../iphone";
import { fitToScreen } from "./fit-to-screen";
import { useUssd } from "../use-ussd";

const STORE = "sauki-phone-v1";
type Setup = { number: string; key: string };

// Safari throws on any use of localStorage when the visitor blocks cookies. The phone then works
// until the page is closed, instead of not opening at all.
let unsaved = "";

function load(): string {
  try {
    return localStorage.getItem(STORE) ?? unsaved;
  } catch {
    return unsaved;
  }
}

function save(setup: Setup | null) {
  unsaved = setup ? JSON.stringify(setup) : "";
  try {
    if (setup) localStorage.setItem(STORE, unsaved);
    else localStorage.removeItem(STORE);
  } catch {
    // Kept in memory only.
  }
  window.dispatchEvent(new StorageEvent("storage", { key: STORE }));
}

function parse(raw: string | null): Setup {
  try {
    const value = JSON.parse(raw ?? "") as Partial<Setup>;
    return { number: String(value.number ?? ""), key: String(value.key ?? "") };
  } catch {
    return { number: "", key: "" };
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

const nationalDigits = (number: string) => number.replace(/\D/g, "").replace(/^(234|0)/, "");

/**
 * Sauki on a real phone's whole screen. The number and access key are kept on this phone only.
 * `npm run phone:link` shows a QR code that carries the key after the "#", a part of the address
 * browsers never send to a server; it is removed from the address bar as soon as it is read.
 * `npm run phone:invite` makes a link for one beta user, with a key for their number only.
 */
export function PocketPhone({ serviceCode, explorer, needsKey }: { serviceCode: string; explorer: "public" | "testnet"; needsKey: boolean }) {
  const raw = useSyncExternalStore(subscribe, load, () => null);
  const setup = parse(raw);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    const link = new URLSearchParams(window.location.hash.slice(1));
    const key = link.get("key");
    if (!key) return;
    window.history.replaceState(null, "", window.location.pathname);
    // A beta user's link also names the one number its key works for.
    save({ number: link.get("number") ?? parse(load()).number, key });
  }, []);

  const digits = nationalDigits(setup.number);
  const ussd = useUssd({ phoneNumber: `+234${digits}`, accessKey: needsKey ? setup.key : null });

  if (raw === null) return <Opening />;
  const ready = digits.length === 10 && (!needsKey || setup.key !== "");

  return (
    <Screen>
      {ready && !editing ? (
        <Dialler
          serviceCode={serviceCode}
          ussd={ussd}
          notReady={null}
          explorer={explorer}
          footer={
            <button type="button" onClick={() => setEditing(true)} className="mx-auto block min-h-11 px-4 text-center text-[13px] text-white/55">
              Sauki demo phone · 0{digits.slice(0, 3)} {digits.slice(3, 6)} {digits.slice(6)}
            </button>
          }
        />
      ) : (
        <SetupForm key={setup.key} setup={setup} needsKey={needsKey} onDone={() => setEditing(false)} />
      )}
    </Screen>
  );
}

/** Exactly the part of the real phone's screen that can be seen. See fit-to-screen.ts. */
function Screen({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => (ref.current ? fitToScreen(ref.current) : undefined), []);
  return (
    <div
      ref={ref}
      className="phone-screen fixed inset-x-0 top-0 h-[var(--screen,100dvh)] translate-y-[var(--shift,0px)] overflow-hidden bg-black font-[-apple-system,BlinkMacSystemFont,'SF_Pro_Display','Helvetica_Neue',Arial,sans-serif] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] text-white"
    >
      {children}
    </div>
  );
}

/**
 * What the server sends, so a slow connection shows something at once. The advice appears by CSS
 * after a few seconds, because it is needed exactly when the scripts have not arrived.
 */
function Opening() {
  return (
    <div className="phone-screen fixed inset-0 flex flex-col items-center justify-center bg-black px-8 text-center font-[-apple-system,BlinkMacSystemFont,'Helvetica_Neue',Arial,sans-serif] text-white">
      <p className="text-[20px] font-semibold">Opening the Sauki phone…</p>
      {/* Says to reload rather than linking here: a link would lose the key after the "#". */}
      <p className="late mt-4 max-w-[320px] text-[15px] leading-snug text-white/70">
        This is taking longer than it should. Switch from Wi-Fi to mobile data, or the other way round, then reload this page.
      </p>
    </div>
  );
}

function SetupForm({ setup, needsKey, onDone }: { setup: Setup; needsKey: boolean; onDone: () => void }) {
  const [number, setNumber] = useState(setup.number);
  const [key, setKey] = useState(setup.key);
  const [copied, setCopied] = useState(false);
  const valid = nationalDigits(number).length === 10 && (!needsKey || key.trim() !== "");
  const field = "mt-1.5 block w-full rounded-xl bg-[#1c1c1e] px-4 py-3.5 text-[17px] outline-none! focus-visible:ring-2 focus-visible:ring-[#0a84ff]";

  return (
    <form
      className="mx-auto flex h-full max-w-[430px] flex-col overflow-y-auto px-6 pb-8 pt-10"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        save({ number, key: key.trim() });
        onDone();
      }}
    >
      <h1 className="text-[30px] font-bold leading-tight tracking-tight">Set up this phone</h1>
      <p className="mt-2 text-[15px] leading-snug text-white/60">
        On a mobile network your SIM tells Sauki who is calling. Here you enter the number once, and it stays on this phone.
      </p>
      <label className="mt-7 block">
        <span className="text-[14px] text-white/60">Your Nigerian number</span>
        <input className={field} inputMode="tel" autoComplete="tel-national" placeholder="0803 123 4567" value={number} onChange={(e) => setNumber(e.target.value.slice(0, 20))} />
      </label>
      {needsKey && (
        <label className="mt-5 block">
          <span className="text-[14px] text-white/60">Access key</span>
          <input className={`${field} [-webkit-text-security:disc]`} autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} placeholder="Paste it here" value={key} onChange={(e) => setKey(e.target.value.slice(0, 200))} />
        </label>
      )}
      <button type="submit" disabled={!valid} className="mt-8 min-h-13 rounded-full bg-[#30d158] text-[17px] font-semibold text-black transition active:brightness-75 disabled:opacity-35">
        Open the phone
      </button>
      {setup.key && (
        <div className="mt-6 space-y-1 text-[15px] text-[#0a84ff]">
          <button
            type="button"
            className="block min-h-11"
            onClick={() => void navigator.clipboard.writeText(setup.key).then(() => setCopied(true), () => undefined)}
          >
            {copied ? "Copied. Paste it in the Home Screen version." : "Copy the access key"}
          </button>
          <button type="button" className="block min-h-11 text-[#ff453a]" onClick={() => save(null)}>
            Forget this phone&apos;s number and key
          </button>
        </div>
      )}
    </form>
  );
}
