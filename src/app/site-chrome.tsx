import Link from "next/link";
import { MobileMenu } from "./mobile-menu";

export const REPO_URL = "https://github.com/nofazechris/sauki";
/** Invites are asked for by private message on X. */
export const INVITE_URL = "https://x.com/nofazechris";

/** Same order as the sections on the landing page. */
const NAV = [
  ["Features", "/#features"],
  ["How it works", "/#how"],
  ["Why USSD", "/#why"],
  ["Security", "/#security"],
  ["Closed beta", "/#beta"],
  ["Questions", "/#questions"],
] as const;

/** The mark: an asterisk and a hash, the two keys every USSD code starts and ends with. */
export function Mark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="5" fill="var(--signal)" />
      <g stroke="#fff" strokeWidth="2.6" strokeLinecap="round">
        <path d="M10 7.5v9M6.1 9.75l7.8 4.5M6.1 14.25l7.8-4.5" />
        <path d="M20.5 15.5l-1.6 10M25.5 15.5l-1.6 10M17.5 19h9.5M16.8 22.5h9.5" />
      </g>
    </svg>
  );
}

/** Where developers and judges find the one command that runs Sauki with free test money. */
export const RUN_URL = `${REPO_URL}#how-to-run`;

/**
 * `demo`: whether visitors may use the browser phone. That is only true of a copy running on
 * test money; on the live site the phone is private and the button asks for an invite.
 */
export function SiteHeader({ demo }: { demo: boolean }) {
  const cta = "inline-flex min-h-11 items-center rounded-full bg-ink px-5 text-[15px] font-semibold text-paper transition hover:bg-signal hover:text-white";
  return (
    <header className="sticky top-0 z-20 px-[max(4vw,12px)] pt-3">
      <div className="relative mx-auto flex max-w-[1240px] items-center justify-between gap-4 rounded-full border border-line bg-[#141416]/90 py-2 pl-4 pr-2 backdrop-blur-md">
        <Link href="/" className="flex items-center gap-2.5 text-xl font-extrabold tracking-tight">
          <Mark />
          <span className="wide">Sauki</span>
        </Link>
        <nav aria-label="Sections" className="hidden items-center gap-7 text-[15px] text-mute lg:flex">
          {NAV.map(([label, href]) => (
            <Link key={href} href={href} className="py-2 transition hover:text-ink">
              {label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          {demo ? (
            <Link href="/demo" className={cta}>Try the demo</Link>
          ) : (
            <a href={INVITE_URL} target="_blank" rel="noreferrer" className={cta}>Get an invite</a>
          )}
          <MobileMenu links={NAV} />
        </div>
      </div>
    </header>
  );
}

export function SiteFooter({ demo }: { demo: boolean }) {
  return (
    <footer className="px-[max(5vw,16px)] pb-10 pt-6">
      <div className="mx-auto flex max-w-[1240px] flex-col gap-5 border-t border-line pt-7 text-sm text-mute md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-2.5">
          <Mark className="h-6 w-6 shrink-0" />
          <span>
            <span className="font-bold text-ink">Sauki</span>, built on Stellar for Stellar Hacks: Full Orbit 2026.
          </span>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          {demo && <Link href="/demo" className="py-2 hover:text-ink">Demo</Link>}
          <a href={REPO_URL} target="_blank" rel="noreferrer" className="py-2 hover:text-ink">Source code</a>
          <a href={INVITE_URL} target="_blank" rel="noreferrer" className="py-2 hover:text-ink">X</a>
          <a href="/api/health" className="py-2 hover:text-ink">Service status</a>
        </div>
      </div>
    </footer>
  );
}
