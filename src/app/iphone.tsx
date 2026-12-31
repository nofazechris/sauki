"use client";

import { useRef, useState } from "react";
import { asksForPin, type Ussd } from "./use-ussd";

const KEYS: [string, string][] = [
  ["1", ""], ["2", "ABC"], ["3", "DEF"],
  ["4", "GHI"], ["5", "JKL"], ["6", "MNO"],
  ["7", "PQRS"], ["8", "TUV"], ["9", "WXYZ"],
  ["*", ""], ["0", "+"], ["#", ""],
];

/**
 * The dialler, styled after an iPhone's keypad and USSD alerts. It fills whatever holds it: the
 * drawn iPhone on /demo, or the whole screen of a real phone on /phone.
 */
export function Dialler({ serviceCode, ussd, notReady, explorer, footer }: {
  serviceCode: string;
  ussd: Ussd;
  /** Why this phone can't dial yet, or null when it can. */
  notReady: string | null;
  explorer: "public" | "testnet";
  footer?: React.ReactNode;
}) {
  const [typed, setTyped] = useState("");
  const [input, setInput] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const replyRef = useRef<HTMLInputElement>(null);

  const { screen, busy } = ussd;
  const open = busy || screen !== null || notice !== null;
  const canReply = screen?.type === "CON";
  const asksPin = canReply && asksForPin(screen.message);
  const asksText = canReply && /Stellar address/.test(screen.message);
  // An iPhone's phone keypad has no dot, so amounts like 0.2 need the decimal one.
  const asksAmount = canReply && /Enter amount of/.test(screen.message);

  function press(key: string) {
    if (!open) setTyped((t) => (t + key).slice(0, 24));
  }

  function call() {
    if (open) return;
    // As on a real phone, the green button on an empty screen brings back the last number.
    if (!typed) return setTyped(serviceCode);
    if (notReady) return setNotice(notReady);
    if (typed !== serviceCode) return setNotice(`Error performing request. This phone only answers ${serviceCode}.`);
    setInput("");
    // iOS only opens the keyboard from a tap, so take focus now and keep it for every reply.
    replyRef.current?.focus({ preventScroll: true });
    ussd.dial();
  }

  function reply() {
    if (busy || !canReply) return;
    replyRef.current?.focus({ preventScroll: true });
    ussd.reply(input);
    setInput("");
  }

  function close() {
    replyRef.current?.blur();
    setInput("");
    setNotice(null);
    ussd.hangUp();
  }

  return (
    <div
      className="relative flex h-full w-full touch-manipulation select-none flex-col bg-black font-[-apple-system,BlinkMacSystemFont,'SF_Pro_Display','Helvetica_Neue',Arial,sans-serif] text-white [-webkit-tap-highlight-color:transparent] [container-type:size]"
      onKeyDown={(e) => {
        if (open || e.metaKey || e.ctrlKey || e.altKey) return;
        if (/^[\d*#]$/.test(e.key)) press(e.key);
        else if (e.key === "Backspace") setTyped((t) => t.slice(0, -1));
      }}
    >
      {/* Number being dialled */}
      <div className="flex min-h-0 flex-1 flex-col items-center justify-end pb-[2.4cqh]">
        <p aria-live="polite" className="h-[1.2em] whitespace-nowrap text-[min(10cqw,40px)] leading-[1.2] tracking-tight">
          {typed}
        </p>
        <div className="flex h-9 items-center text-[min(4.1cqw,16px)] text-[#0a84ff]">
          {ussd.lastRef && !typed ? (
            <a href={`https://stellar.expert/explorer/${explorer}/tx/${ussd.lastRef}`} target="_blank" rel="noreferrer" className="px-3 py-2">
              View payment on Stellar
            </a>
          ) : (
            !typed && (
              <button type="button" onClick={() => setTyped(serviceCode)} className="px-3 py-2">
                Enter {serviceCode}
              </button>
            )
          )}
        </div>
      </div>

      {/* Keypad */}
      <div className="mx-auto grid grid-cols-3 gap-x-[6.2cqw] gap-y-[1.7cqh] [--key:min(19.6cqw,10.6cqh)]">
        {KEYS.map(([k, letters]) => (
          <button
            key={k}
            type="button"
            aria-label={k === "*" ? "star" : k === "#" ? "hash" : k}
            onClick={() => press(k)}
            className="flex h-[var(--key)] w-[var(--key)] flex-col items-center justify-center rounded-full bg-[#333336] transition-colors duration-200 active:bg-[#737378] active:duration-0"
          >
            <span className={`text-[calc(var(--key)*0.46)] leading-none ${k === "*" ? "translate-y-[0.14em] text-[calc(var(--key)*0.62)]" : ""}`}>{k}</span>
            {(letters || k === "1") && (
              <span className="mt-[0.15em] h-[1em] text-[calc(var(--key)*0.135)] font-semibold leading-none tracking-[0.14em]">{letters}</span>
            )}
          </button>
        ))}
        <span />
        <button
          type="button"
          onClick={call}
          aria-label={typed ? `Call ${typed}` : "Call"}
          className="flex h-[var(--key)] w-[var(--key)] items-center justify-center rounded-full bg-[#30d158] transition active:brightness-75"
        >
          <svg viewBox="0 0 24 24" className="h-[46%] w-[46%]" fill="#fff" aria-hidden>
            <path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.2.4 2.4.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.2.2 2.5.6 3.6.1.3 0 .7-.2 1z" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => setTyped((t) => t.slice(0, -1))}
          aria-label="Delete"
          className={`flex h-[var(--key)] w-[var(--key)] items-center justify-center transition active:opacity-50 ${typed ? "" : "invisible"}`}
        >
          <svg viewBox="0 0 28 20" className="w-[40%]" aria-hidden>
            <path d="M9 1h16a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H9l-8-9z" fill="#8e8e93" />
            <path d="M13.5 6.5l7 7M20.5 6.5l-7 7" stroke="#000" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <div className="shrink-0 pt-[2.2cqh]">{footer}</div>

      {/* USSD alert. Always mounted, because iOS needs the reply box to exist when the call is tapped. */}
      <div className={`absolute inset-0 flex justify-center bg-black/45 pt-[calc(var(--room)*0.13)] [--room:min(100cqh,var(--seen,100cqh))] transition-opacity duration-150 ${open ? "" : "pointer-events-none opacity-0"}`} aria-hidden={!open}>
        <div role="dialog" aria-label="USSD message" className="flex max-h-[calc(var(--room)*0.82)] w-[min(82cqw,330px)] flex-col self-start overflow-hidden rounded-[14px] bg-[#252528]/95 shadow-2xl backdrop-blur-xl">
          <p aria-live="polite" className={`min-h-0 overflow-y-auto whitespace-pre-wrap px-5 pt-5 text-[15.5px] leading-[1.36] [overflow-wrap:anywhere] ${busy ? "pb-5 text-center text-white/70" : canReply ? "pb-3" : "pb-5"}`}>
            {busy ? "USSD code running…" : (notice ?? screen?.message)}
          </p>
          <div className={canReply && !busy ? "px-4 pb-4" : "h-0 overflow-hidden opacity-0"}>
            <input
              ref={replyRef}
              aria-label="Reply"
              tabIndex={canReply ? 0 : -1}
              inputMode={asksText ? "text" : asksAmount ? "decimal" : "tel"}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="send"
              maxLength={64}
              value={input}
              // The decimal keypad shows a comma instead of a dot in some phone regions.
              onChange={(e) => setInput(asksAmount ? e.target.value.replace(",", ".") : e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter") reply();
              }}
              className={`w-full select-text rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-[17px] outline-none! focus-visible:border-white/40 ${asksPin ? "[-webkit-text-security:disc]" : ""}`}
            />
          </div>
          <div className="flex shrink-0 border-t border-white/15 text-[17px] text-[#0a84ff]">
            {busy || canReply ? (
              <>
                <button type="button" onClick={close} className="min-h-11 flex-1 active:bg-white/10">Cancel</button>
                <button type="button" onClick={reply} disabled={busy} className="min-h-11 flex-1 border-l border-white/15 font-semibold active:bg-white/10 disabled:text-white/30">Reply</button>
              </>
            ) : (
              <button type="button" onClick={close} className="min-h-11 flex-1 font-semibold active:bg-white/10">Dismiss</button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** An iPhone 14 Pro drawn around a screen, for people watching on a computer. */
export function IphoneFrame({ carrier, children }: { carrier: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[356px] rounded-[62px] bg-gradient-to-br from-[#77747c] via-[#3b393f] to-[#5a585f] p-[3px] shadow-[0_40px_70px_-20px_rgb(0_0_0/0.8)]">
      <div className="rounded-[59px] bg-black p-[9px]">
        <div className="relative flex aspect-[393/852] flex-col overflow-hidden rounded-[50px] bg-black">
          <div className="relative flex h-[54px] shrink-0 items-center justify-between px-7 pt-1.5 text-[15px] font-semibold" aria-hidden>
            <span className="w-[86px] truncate text-center text-[12.5px]">{carrier}</span>
            <span className="absolute left-1/2 top-[11px] h-[32px] w-[108px] -translate-x-1/2 rounded-full bg-[#0c0c0d] ring-1 ring-white/[0.07]" />
            <span className="flex w-[86px] items-center justify-center gap-1.5">
              <svg viewBox="0 0 18 12" className="h-[11px]" fill="#fff"><rect y="8" width="3" height="4" rx="1" /><rect x="5" y="5.5" width="3" height="6.5" rx="1" /><rect x="10" y="3" width="3" height="9" rx="1" /><rect x="15" width="3" height="12" rx="1" /></svg>
              <svg viewBox="0 0 27 13" className="h-[12px]"><rect x=".5" y=".5" width="22" height="12" rx="3.8" fill="none" stroke="#fff" strokeOpacity=".4" /><rect x="2" y="2" width="19" height="9" rx="2.5" fill="#fff" /><path d="M24 4.5v4c.9-.3 1.5-1.1 1.5-2s-.6-1.7-1.5-2z" fill="#fff" fillOpacity=".5" /></svg>
            </span>
          </div>
          <div className="min-h-0 flex-1">{children}</div>
          <div className="flex h-7 shrink-0 items-end justify-center pb-2" aria-hidden>
            <span className="h-[5px] w-[34%] rounded-full bg-white" />
          </div>
        </div>
      </div>
    </div>
  );
}
