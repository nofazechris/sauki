import Link from "next/link";
import { getConfig } from "@/server/config/env";
import { FeaturePhone } from "./feature-phone";
import { SiteFooter, SiteHeader } from "./site-chrome";

export const dynamic = "force-dynamic";

const FIGURES = [
  {
    value: "200M",
    text: "active mobile lines in Nigeria, MTN and Airtel carrying most of them.",
    source: "NCC data, September 2026",
    href: "https://innovation-village.com/nigerias-mobile-subscriptions-rebound-to-200-million-as-mtn-and-airtel-tighten-market-dominance/",
  },
  {
    value: "140M",
    text: "people live under mobile broadband coverage and still don't use mobile internet. Phones and data cost too much.",
    source: "GSMA, 2025 data",
    href: "https://nairametrics.com/2026/09/17/nigeria-accounts-for-140-million-mobile-internet-usage-gap-gsma-says/",
  },
  {
    value: "669M",
    text: "bank transactions were made over USSD in 2025, 21% more than the year before.",
    source: "CBN 2025 Annual Report, as reported",
    href: "https://guardian.ng/opinion/editorial/consumers-should-not-be-punished-for-failed-ussd-transactions/",
  },
  {
    value: "$92B",
    text: "in crypto reached Nigerians in a year, the most in Sub-Saharan Africa. Stablecoin inflows rise as the naira falls.",
    source: "Chainalysis, July 2024 – June 2025",
    href: "https://www.chainalysis.com/reports/2025-geography-of-cryptocurrency-report/",
  },
];

const STEPS = [
  {
    key: "*384*78#",
    title: "Dial the code",
    text: "Works on any handset on any network. Nothing to install, no data bundle.",
    screen: "Welcome to Sauki\n1. Create account\n2. Login\n3. Help",
  },
  {
    key: "1",
    title: "Create a PIN",
    text: "A Stellar account is opened for that phone number, ready to hold USDC and XLM.",
    screen: "Your account has been created successfully. Your Stellar wallet is ready.",
  },
  {
    key: "2",
    title: "Send to a phone number",
    text: "Enter the number, pick USDC or XLM and the amount. The fee is shown before you confirm.",
    screen: "Confirm payment\nSend 10.00 USDC\nTo +234 *** *** 9876\nNetwork fee: 0.00001 XLM\n1. Confirm\n2. Cancel",
  },
  {
    key: "PIN",
    title: "Confirmed on Stellar",
    text: "Only after the network confirms it does the phone say successful, with a reference anyone can look up.",
    screen: "Payment successful.\n10.00 USDC to +234 *** *** 9876\nRef: 36a1de2c777b9b7e…",
  },
];

const SECURITY = [
  ["Its own Stellar account", "Every registered number gets an individual on-chain account. No shared pool and no balances kept anywhere but Stellar."],
  ["PIN on every payment", "PINs are hashed with Argon2id, never stored or logged, and lock the account after repeated wrong tries."],
  ["Keys stay on the server", "Signing keys are encrypted at rest and never reach a phone, a browser or an API response."],
  ["The real USDC", "USDC is matched by code and Circle's issuer, so look-alike tokens are ignored."],
  ["Paid once, even on retries", "Each payment carries a unique key, so a dropped session or a double tap can't send it twice."],
  ["Deposits from anywhere", "Any Stellar wallet or exchange can pay your address. Deposits appear in your history on their own."],
];

export default function Home() {
  let network: string = "testnet";
  let code = "*384*78#";
  let demo = true;
  try {
    const config = getConfig();
    network = config.stellar.network;
    code = config.ussd.serviceCode;
    demo = config.ussd.simulatorEnabled;
  } catch {
    // Unconfigured server: the landing page still renders; the demo page explains setup.
  }
  const testnet = network !== "public";

  return (
    <>
      <SiteHeader testnet={testnet} demo={demo} />

      <main className="px-[max(5vw,16px)]">
        {/* Hero */}
        <section className="mx-auto grid max-w-[1240px] items-center gap-x-12 gap-y-8 pb-16 pt-10 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] md:pt-14">
          <div>
            <h1 className="max-w-[16ch] text-[clamp(2.2rem,5vw,3.4rem)] font-extrabold leading-[1.05] tracking-tight">
              Send dollars from any phone in Nigeria. No app, no data.
            </h1>
            <p className="wide mt-8 text-[clamp(3rem,9vw,6.4rem)] font-black leading-none tracking-tight text-signal">{code}</p>
            <p className="mt-6 max-w-[58ch] text-mute">
              Dial the code to open a Stellar account for your phone number, hold USDC, and pay anyone by their number.
              It runs on the same USSD menus Nigerians already use for banking and airtime.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              {demo && (
                <Link href="/demo" className="inline-flex min-h-12 items-center bg-signal px-6 font-semibold text-white transition hover:bg-ink">
                  Try the demo
                </Link>
              )}
              <a href="#how" className="inline-flex min-h-12 items-center border-2 border-ink px-6 font-semibold transition hover:bg-ink hover:text-paper">
                How it works
              </a>
            </div>
          </div>
          <FeaturePhone className="mx-auto h-auto w-full max-w-[340px]" />
        </section>

        {/* Nigeria */}
        <section id="nigeria" className="mx-auto max-w-[1240px] border-t-[6px] border-ink py-12">
          <h2 className="max-w-[24ch] text-[clamp(1.9rem,3.6vw,2.8rem)] font-extrabold leading-[1.05] tracking-tight">
            Nigeria already pays by USSD. Most people still can&apos;t use mobile data.
          </h2>
          <div className="mt-10">
            {FIGURES.map((f) => (
              <div key={f.value} className="grid gap-x-10 gap-y-2 border-t border-line py-7 sm:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
                <p className="wide text-[clamp(3rem,7vw,5rem)] font-black leading-none tracking-tight">{f.value}</p>
                <div className="self-end">
                  <p className="max-w-[52ch] text-lg">{f.text}</p>
                  <a href={f.href} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm text-mute underline-offset-4 hover:text-signal hover:underline">
                    {f.source}
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="mx-auto max-w-[1240px] border-t-[6px] border-ink py-12">
          <h2 className="max-w-[24ch] text-[clamp(1.9rem,3.6vw,2.8rem)] font-extrabold leading-[1.05] tracking-tight">
            Four keypresses from dial to a confirmed payment.
          </h2>
          <div className="mt-10">
            {STEPS.map((s) => (
              <div key={s.key} className="grid gap-x-10 gap-y-4 border-t border-line py-8 md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)_minmax(0,19rem)]">
                <p className="wide whitespace-nowrap text-[clamp(2rem,2.9vw,2.6rem)] font-black leading-none tracking-tight text-signal">{s.key}</p>
                <div>
                  <h3 className="text-xl font-bold">{s.title}</h3>
                  <p className="mt-2 max-w-[48ch] text-mute">{s.text}</p>
                </div>
                <pre className="overflow-x-auto whitespace-pre-wrap bg-panel p-4 font-mono text-[13.5px] leading-snug">{s.screen}</pre>
              </div>
            ))}
          </div>
        </section>

        {/* Security */}
        <section id="security" className="mx-auto max-w-[1240px] border-t-[6px] border-ink py-12">
          <h2 className="max-w-[24ch] text-[clamp(1.9rem,3.6vw,2.8rem)] font-extrabold leading-[1.05] tracking-tight">
            A short code on the outside, a real Stellar account underneath.
          </h2>
          <dl className="mt-10 grid gap-x-10 sm:grid-cols-2">
            {SECURITY.map(([title, text]) => (
              <div key={title} className="border-t border-line py-6">
                <dt className="text-lg font-bold">{title}</dt>
                <dd className="mt-1.5 max-w-[52ch] text-mute">{text}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>

      {/* Demo band */}
      {demo && (
        <section className="bg-signal px-[max(5vw,16px)] py-14 text-white">
          <div className="mx-auto flex max-w-[1240px] flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div>
              <h2 className="max-w-[22ch] text-[clamp(1.9rem,3.6vw,2.8rem)] font-extrabold leading-[1.05] tracking-tight">
                Dial it in your browser.
              </h2>
              <p className="mt-3 max-w-[56ch] text-white/85">
                The demo phone uses the same backend a mobile network would. Accounts, balances and payments are real Stellar{" "}
                {network} activity you can check on a block explorer.
              </p>
            </div>
            <Link href="/demo" className="inline-flex min-h-12 shrink-0 items-center bg-white px-7 font-semibold text-[#0e0e0e] transition hover:bg-[#0e0e0e] hover:text-white">
              Open the demo
            </Link>
          </div>
        </section>
      )}

      <div className="pt-10">
        <SiteFooter testnet={testnet} demo={demo} />
      </div>
    </>
  );
}
