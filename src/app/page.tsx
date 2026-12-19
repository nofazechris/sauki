import Link from "next/link";
import { getConfig } from "@/server/config/env";
import { FeaturePhone } from "./feature-phone";
import { INVITE_URL, SiteFooter, SiteHeader } from "./site-chrome";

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

/** The six options of Sauki's real main menu, numbered by the key that opens them. */
const FEATURES = [
  ["1", "Check your balance", "See your USDC and XLM, read straight from Stellar each time you ask."],
  ["2", "Send money", "Pay another Sauki user by phone number, or any Stellar wallet by its address."],
  ["3", "Receive money", "Share your phone number with Sauki users, or your address with anyone on Stellar."],
  ["4", "See your history", "Every payment and deposit, with its status and a Stellar reference you can look up."],
  ["5", "Get your own address", "Your number has its own Stellar account. It isn't a line in someone else's wallet."],
  ["6", "Check your account", "See your number, your wallet's status and which Stellar network you are on."],
];

const STEPS = [
  {
    key: null, // the configured code
    title: "Dial the code",
    text: "USSD works on basic phones, with nothing to install and no data bundle.",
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
    screen: "Confirm payment\nSend 10.00 USDC\nTo +234 *** *** 9876\nNetwork fee: 0.00001 XLM (max 0.005)\n1. Confirm\n2. Cancel",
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

const PROOF_TX = "56154b49a4369fe72ebe708813cca773f6506befb7dfcd45a3f9219ac44d3bf0";

const TESTNET_FACTS = [
  ["Who", "Anyone, anywhere. No wallet, sign-up or Nigerian SIM needed."],
  ["Money", "Free test USDC and XLM with no value. The accounts and payments are real Stellar Testnet records."],
  ["How you dial", "On the demo phone in your browser."],
];

const MAINNET_FACTS = [
  ["Who", "Invited phone numbers only."],
  ["Money", "Real USDC and XLM, with a starting limit of 25 per payment and 100 a day for each."],
  ["How you dial", "On your own phone, once Nigerian networks approve our live code."],
];

function questions(code: string): [string, string][] {
  return [
    [
      `Can I dial ${code} on my own phone today?`,
      "Not yet. It is a demo code that only the phone on this site answers. A live code has to be issued through a USSD provider and approved by the mobile networks. We will publish ours here when we have it.",
    ],
    ["Is the money on this site real?", "No. The demo uses Stellar's test network, so the tokens are worth nothing. Everything else is the real thing: each payment is signed, sent and confirmed on Stellar."],
    ["What does a payment cost?", "The Stellar network fee is shown before you confirm, usually 0.00001 XLM and never more than 0.005 XLM. On a real phone, your mobile network may also charge for the USSD session."],
    ["What if the session drops halfway?", "Nothing is sent until you confirm with your PIN, and one payment can't go out twice. If Stellar is slow, Sauki says the payment is pending, never successful."],
    ["Can I change dollars to naira?", "Not yet. Cashing in and out needs licensed partners, and it comes after the closed beta."],
  ];
}

export default function Home() {
  let network: string = "testnet";
  let code = "*384*78#";
  let demo = true;
  let demoCode = true;
  try {
    const config = getConfig();
    network = config.stellar.network;
    code = config.ussd.serviceCode;
    // While a browser phone answers the code, no mobile network does.
    demoCode = config.ussd.simulatorEnabled;
    // On mainnet the demo phone is private (access key), so the public page never links to it.
    demo = config.ussd.simulatorEnabled && network !== "public";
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
            {demoCode && (
              <p className="mt-4 max-w-[52ch] border-l-4 border-signal pl-4">
                {testnet
                  ? "This is a demo code. It works on the phone in your browser, not on a real network yet."
                  : "This is a demo code. It doesn't work on a real network yet."}
              </p>
            )}
            <p className="mt-6 max-w-[58ch] text-mute">
              Sauki opens a Stellar account for a phone number, holds digital dollars (USDC), and pays other users by their number.
              It uses the same kind of USSD menu Nigerians already dial for banking and airtime.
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

        {/* Features */}
        <section id="features" className="mx-auto max-w-[1240px] border-t-[6px] border-ink py-12">
          <h2 className="max-w-[24ch] text-[clamp(1.9rem,3.6vw,2.8rem)] font-extrabold leading-[1.05] tracking-tight">
            A dollar account in six menu options.
          </h2>
          <ol className="mt-10 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(([key, title, text]) => (
              <li key={key} className="grid grid-cols-[3.25rem_minmax(0,1fr)] border-t border-line py-7">
                <span className="wide text-[2.6rem] font-black leading-[0.9] tracking-tight text-signal" aria-hidden>
                  {key}
                </span>
                <div>
                  <h3 className="text-xl font-bold leading-tight">{title}</h3>
                  <p className="mt-2 max-w-[40ch] text-mute">{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* How it works */}
        <section id="how" className="mx-auto max-w-[1240px] border-t-[6px] border-ink py-12">
          <h2 className="max-w-[24ch] text-[clamp(1.9rem,3.6vw,2.8rem)] font-extrabold leading-[1.05] tracking-tight">
            From dialling to a confirmed payment in four steps.
          </h2>
          <div className="mt-10">
            {STEPS.map((s) => (
              <div key={s.title} className="grid gap-x-10 gap-y-4 border-t border-line py-8 md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)_minmax(0,19rem)]">
                <p className="wide whitespace-nowrap text-[clamp(2rem,2.9vw,2.6rem)] font-black leading-none tracking-tight text-signal">{s.key ?? code}</p>
                <div>
                  <h3 className="text-xl font-bold">{s.title}</h3>
                  <p className="mt-2 max-w-[48ch] text-mute">{s.text}</p>
                </div>
                <pre className="overflow-x-auto whitespace-pre-wrap bg-panel p-4 font-mono text-[13.5px] leading-snug">{s.screen}</pre>
              </div>
            ))}
          </div>
        </section>

        {/* Why USSD */}
        <section id="why" className="mx-auto max-w-[1240px] border-t-[6px] border-ink py-12">
          <h2 className="max-w-[24ch] text-[clamp(1.9rem,3.6vw,2.8rem)] font-extrabold leading-[1.05] tracking-tight">
            Nigerians already know USSD. Millions still don&apos;t use mobile internet.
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

        {/* Testnet and mainnet */}
        <section id="beta" className="mx-auto max-w-[1240px] border-t-[6px] border-ink py-12">
          <h2 className="max-w-[24ch] text-[clamp(1.9rem,3.6vw,2.8rem)] font-extrabold leading-[1.05] tracking-tight">
            Try it on Testnet now. Real money comes by invitation.
          </h2>
          <div className="mt-10 grid gap-6 lg:grid-cols-2">
            <Access title="Testnet" status="Open now" facts={TESTNET_FACTS} open>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                {demo && (
                  <Link href="/demo" className="inline-flex min-h-12 items-center bg-signal px-6 font-semibold text-white transition hover:bg-ink hover:text-paper">
                    Try the demo
                  </Link>
                )}
                <a
                  href={`https://stellar.expert/explorer/testnet/tx/${PROOF_TX}`}
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-4 hover:text-signal"
                >
                  See a payment made on this site ↗
                </a>
              </div>
            </Access>
            <Access title="Mainnet" status={testnet ? "Closed beta, not open yet" : "Closed beta"} facts={MAINNET_FACTS}>
              <p className="max-w-[46ch] text-mute">
                {testnet
                  ? "The app is built and tested for it. Before we invite anyone, we still need the live USSD code, separate hosting and a funded account."
                  : "Invitations go out in small groups while we test with real payments."}
              </p>
              <a
                href={INVITE_URL}
                target="_blank"
                rel="noreferrer"
                className="mt-5 inline-flex min-h-12 items-center border-2 border-ink px-6 font-semibold transition hover:bg-ink hover:text-paper"
              >
                Request an invite ↗
              </a>
              <p className="mt-3 text-sm text-mute">Opens a short form on GitHub. Don&apos;t post your phone number there.</p>
            </Access>
          </div>
        </section>

        {/* Questions */}
        {testnet && (
          <section id="questions" className="mx-auto max-w-[1240px] border-t-[6px] border-ink py-12">
            <h2 className="text-[clamp(1.9rem,3.6vw,2.8rem)] font-extrabold leading-[1.05] tracking-tight">Questions</h2>
            <dl className="mt-10">
              {questions(code).map(([q, a]) => (
                <div key={q} className="grid gap-x-10 gap-y-2 border-t border-line py-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
                  <dt className="max-w-[28ch] text-lg font-bold leading-snug">{q}</dt>
                  <dd className="max-w-[60ch] text-mute">{a}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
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

/** One network's card: what it is, who it is for, and what to do next. */
function Access({ title, status, facts, open = false, children }: {
  title: string;
  status: string;
  facts: string[][];
  open?: boolean;
  children: React.ReactNode;
}) {
  return (
    <article className={`flex flex-col bg-panel p-6 sm:p-8 ${open ? "outline outline-2 -outline-offset-2 outline-signal" : ""}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h3 className="wide text-[2rem] font-black leading-none tracking-tight">{title}</h3>
        <p className={`font-semibold ${open ? "text-signal" : "text-mute"}`}>{status}</p>
      </div>
      <dl className="mb-7 mt-6">
        {facts.map(([label, text]) => (
          <div key={label} className="grid gap-x-6 gap-y-0.5 border-t border-line py-3.5 sm:grid-cols-[7.5rem_minmax(0,1fr)]">
            <dt className="text-mute">{label}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-auto">{children}</div>
    </article>
  );
}
