"use client";

import Link from "next/link";
import { useState } from "react";

/** The section links on small screens, folded behind one button. */
export function MobileMenu({ links }: { links: readonly (readonly [label: string, href: string])[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="lg:hidden" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="mobile-menu"
        aria-label={open ? "Close menu" : "Open menu"}
        onClick={() => setOpen((o) => !o)}
        className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/20"
      >
        <svg viewBox="0 0 20 20" className="h-5 w-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          {open ? <path d="M5 5l10 10M15 5L5 15" /> : <path d="M3 7h14M3 13h14" />}
        </svg>
      </button>
      {open && (
        <nav id="mobile-menu" aria-label="Sections" className="absolute inset-x-0 top-full mt-2 rounded-3xl border border-line bg-panel p-3 shadow-2xl">
          {links.map(([label, href]) => (
            <Link key={href} href={href} onClick={() => setOpen(false)} className="flex min-h-12 items-center rounded-2xl px-4 text-lg font-semibold hover:bg-white/10">
              {label}
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
