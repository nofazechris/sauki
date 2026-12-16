import Link from "next/link";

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

/** `demo`: whether this deployment offers the browser demo (Testnet only). */
export function SiteHeader({ testnet, demo = testnet }: { testnet: boolean; demo?: boolean }) {
  return (
    <header className="px-[max(5vw,16px)] pt-5">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-x-8 gap-y-3 border-b-[6px] border-ink pb-4">
        <Link href="/" className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight">
          <Mark />
          <span className="wide">Sauki</span>
        </Link>
        <nav className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[15px]">
          <Link href="/#how" className="hover:text-signal">How it works</Link>
          <Link href="/#nigeria" className="hover:text-signal">Nigeria</Link>
          <Link href="/#security" className="hover:text-signal">Security</Link>
          {demo && (
            <Link
              href="/demo"
              className="inline-flex min-h-11 items-center bg-ink px-5 font-semibold text-paper transition hover:bg-signal"
            >
              Try the demo
            </Link>
          )}
        </nav>
      </div>
      <p className="mx-auto mt-3 flex max-w-[1240px] items-center gap-2 text-sm text-mute">
        <span className="inline-block h-2 w-2 bg-signal" aria-hidden />
        {testnet
          ? "Live on Stellar Testnet. Balances are test tokens with no value."
          : "Closed beta on Stellar. Invite only, with limits on every account."}
      </p>
    </header>
  );
}

export function SiteFooter({ testnet, demo = testnet }: { testnet: boolean; demo?: boolean }) {
  return (
    <footer className="px-[max(5vw,16px)] pb-10">
      <div className="mx-auto flex max-w-[1240px] flex-col gap-4 border-t-[6px] border-ink pt-5 text-sm text-mute md:flex-row md:items-start md:justify-between">
        <div className="flex items-center gap-2.5">
          <Mark className="h-5 w-5" />
          <span>
            <span className="font-bold text-ink">Sauki</span>, built on Stellar for Stellar Hacks: Full Orbit 2026.
            {testnet ? " Testnet only." : " Closed beta."}
          </span>
        </div>
        <div className="flex gap-6">
          {demo && <Link href="/demo" className="hover:text-ink">Demo</Link>}
          <a href="/api/health" className="hover:text-ink">Service status</a>
        </div>
      </div>
    </footer>
  );
}
