import Link from "next/link";
import { getConfig } from "@/server/config/env";
import { DemoVideo } from "./demo-video";
import { DiallingPhone } from "./dialling-phone";
import { INVITE_URL, RUN_URL, SiteFooter, SiteHeader } from "./site-chrome";

// Ready-made and served from the visitor's nearest location, then refreshed in the background.
// It only depends on the server's settings, never on who is asking.
export const revalidate = 300;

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
    href: "https://leadership.ng/e-payments-hit-n3-46quadrillion-amid-143-4m-pan-african-transactions-cbn/",
  },
  {
    value: "$38B",
    text: "of crypto activity in a year. Nigeria ranks third in the world for grassroots crypto adoption.",
    source: "Chainalysis, July 2025 – June 2026",
    href: "https://www.chainalysis.com/blog/sub-saharan-africa-crypto-adoption-2026/",
  },
];

/** The six options of Sauki's real main menu, numbered by the key that opens them. */
const FEATURES = [
  ["1", "Check your balance", "See your USDC and XLM, read straight from Stellar each time you ask."],
  ["2", "Send money", "Pay another Sauki user by phone number, or any Stellar wallet by its address."],
  ["3", "Receive money", "Share your phone number with Sauki users, or your address with anyone on Stellar."],
  ["4", "See your history", "Every payment and deposit, with its status and a Stellar reference you can look up."],
  ["5", "Get your own address", "Your number has its own Stellar account. It isn't a line in someone else's wallet."],
  ["6", "Check your account", "See your number, your wallet's status and when you joined."],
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
    text: "Enter the number, pick USDC or XLM and the amount. You check everything before you confirm, and Sauki pays the network fee.",
    screen: "Confirm payment\nSend 10.00 USDC\nTo +234 *** *** 9876\nNetwork fee:\nfree, paid by Sauki\n1. Confirm\n2. Cancel",
  },
  {
    key: "PIN",
    title: "Confirmed on Stellar",
    text: "Only after the network confirms it does the phone say successful, with a reference anyone can look up.",
    screen: "Payment successful.\n10.00 USDC to\n+234 *** *** 9876\nRef: 36a1de2c777b9b7e…",
  },
];

const SECURITY = [
  ["Its own Stellar account", "Every registered number gets an individual on-chain account. No shared pool and no balances kept anywhere but Stellar."],
  ["PIN on every payment", "PINs are hashed with Argon2id, never stored or logged, and can be changed from the menu. Repeated wrong tries lock the account."],
  ["Keys stay on the server", "Signing keys are encrypted at rest and never reach a phone, a browser or an API response."],
  ["The real USDC", "USDC is matched by code and Circle's issuer, so look-alike tokens are ignored."],
  ["Paid once, even on retries", "Each payment carries a unique key, so a dropped session or a double tap can't send it twice."],
  ["Deposits from anywhere", "Any Stellar wallet or exchange can pay your address. Deposits appear in your history on their own."],
];

const LIMITS = [
  ["Who can join", "Invited Nigerian phone numbers"],
  ["Per payment", "Up to 25 USDC or 25 XLM"],
  ["Per day", "Up to 100 USDC and 100 XLM"],
];

function questions(code: string, testnet: boolean): [string, string][] {
  return [
    [
      `Can I dial ${code} on my own phone today?`,
      "Not yet. It is a demo code, so no mobile network answers it. A live code has to be issued through a USSD provider and approved by the networks. We will publish ours here when we have it.",
    ],
    testnet
      ? ["Is the money on this copy real?", "No. This copy runs on Stellar's test network, so its tokens are worth nothing. Each payment is still signed, sent and confirmed on Stellar."]
      : ["Is the money real?", "Yes. Sauki runs on Stellar's main network with real USDC and XLM. That is why the beta is by invitation, with a limit on every account."],
    [
      "Can I try it without an invite?",
      "Yes, on your own computer. The code is open, and one command starts a copy with free test money and a phone in your browser.",
    ],
    ["What does a payment cost?", "Sauki charges nothing and pays the Stellar network fee for you, so you can send dollars without owning any XLM. On a real phone, your mobile network may charge for the USSD session."],
    ["What if the session drops halfway?", "Nothing is sent until you confirm with your PIN, and one payment can't go out twice. If Stellar is slow, Sauki says the payment is pending, never successful."],
    ["Can I change dollars to naira?", "Not yet. Cashing in and out needs licensed partners, and it comes after the closed beta."],
  ];
}

const H2 = "text-balance text-[clamp(2.1rem,4.6vw,3.7rem)] font-extrabold leading-[1.02] tracking-[-0.03em]";
const PRIMARY = "inline-flex min-h-13 items-center justify-center rounded-full bg-signal px-7 font-semibold text-white transition hover:bg-ink hover:text-paper";
const SECONDARY = "inline-flex min-h-13 items-center justify-center rounded-full border border-white/25 px-7 font-semibold transition hover:border-ink hover:bg-ink hover:text-paper";

export default function Home() {
  let testnet = true;
  let code = "*384*78#";
  let demo = true;
  let demoCode = true;
  try {
    const config = getConfig();
    testnet = config.stellar.network !== "public";
    code = config.ussd.serviceCode;
    // While a browser phone answers the code, no mobile network does.
    demoCode = config.ussd.simulatorEnabled;
    // On mainnet the demo phone is private (access key), so the public page never links to it.
    demo = config.ussd.simulatorEnabled && testnet;
  } catch {
    // Unconfigured server: the landing page still renders; the demo page explains setup.
  }
  const middle = code.lastIndexOf("*") > 0 ? code.lastIndexOf("*") : Math.ceil(code.length / 2);
  const [left, right] = [code.slice(0, middle), code.slice(middle)];
  const invite = (className: string) => (
    <a href={INVITE_URL} target="_blank" rel="noreferrer" className={className}>
      Request an invite
    </a>
  );

  return (
    <>
      <SiteHeader demo={demo} />

      <main>
        {/* Hero: the words, then the code in giant type with the phone standing in front of it. */}
        <section className="relative overflow-x-clip px-[max(5vw,16px)] pt-14 md:pt-20">
          <div className="mx-auto max-w-[1240px] text-center">
            <p className="text-[15px] text-mute">
              {testnet ? "This copy runs on test money" : "Closed beta on Stellar, by invitation"}
            </p>
            <h1 className="mx-auto mt-4 max-w-[15ch] text-balance text-[clamp(2.55rem,8vw,6.4rem)] font-extrabold leading-[0.95] tracking-[-0.045em]">
              Send dollars from any phone.
            </h1>
            <p className="mx-auto mt-6 max-w-[46ch] text-balance text-[clamp(1.05rem,1.6vw,1.3rem)] leading-snug text-mute">
              Sauki gives a Nigerian phone number its own dollar account on Stellar. Dial a code, pick a number, send. No app and no data.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              {demo ? <Link href="/demo" className={PRIMARY}>Try the demo</Link> : invite(PRIMARY)}
              <a href="#video" className={SECONDARY}>Watch the video</a>
            </div>
          </div>

          <div className="relative mx-auto mt-10 max-w-[1240px] md:mt-14">
            <div aria-hidden className="absolute inset-x-0 top-[18%] -z-10 mx-auto h-[65%] max-w-[900px] rounded-full bg-signal/25 blur-[110px]" />
            {/* Whole above the phone on small screens; on wide ones its two halves stand either side. */}
            <p className="wide -mb-[0.16em] whitespace-nowrap text-center text-[18.5vw] font-black leading-none tracking-[-0.05em] text-signal lg:hidden">{code}</p>
            <p aria-hidden className="wide absolute inset-x-0 top-[13%] hidden grid-cols-2 gap-x-[330px] whitespace-nowrap text-[min(13.2vw,11.4rem)] font-black leading-none tracking-[-0.05em] text-signal lg:grid">
              <span className="text-right">{left}</span>
              <span>{right}</span>
            </p>
            <DiallingPhone code={code} className="relative mx-auto w-[min(62vw,290px)]" />

            <div className="relative mx-auto mt-2 max-w-[350px] rounded-3xl bg-ink p-5 text-paper shadow-2xl sm:p-6 lg:absolute lg:right-[3%] lg:top-[46%] lg:mt-0 lg:w-[300px] lg:rotate-[4deg]">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Payment sent</span>
                <span className="text-sm text-black/60">Example</span>
              </div>
              <p className="wide mt-4 text-[2.6rem] font-black leading-none tracking-tight">10.00 <span className="text-[1.3rem]">USDC</span></p>
              <dl className="mt-5 space-y-2.5 border-t border-dashed border-black/25 pt-4 text-[15px]">
                {[["To", "+234 *** *** 9876"], ["Fee", "Free, paid by Sauki"], ["Status", "Confirmed on Stellar"]].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4">
                    <dt className="text-black/60">{k}</dt>
                    <dd className="font-semibold">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>

            {demoCode && (
              <p className="relative mx-auto mt-6 max-w-[36ch] text-center text-[15px] text-mute lg:absolute lg:left-[3%] lg:top-[52%] lg:mt-0 lg:w-[250px] lg:text-left">
                <b className="text-ink">{code} is a demo code.</b>{" "}
                {testnet ? "It works on the phone in your browser, not on a mobile network yet." : "Mobile networks don't answer it yet. Our live code will be published here."}
              </p>
            )}
          </div>
        </section>

        {/* Demo video */}
        <section className="px-[max(4vw,12px)] pt-24 md:pt-32">
          <div id="video" className="mx-auto max-w-[1040px] text-center">
            <h2 className={H2}>Watch a real payment go through.</h2>
            <p className="mx-auto mb-8 mt-4 max-w-[52ch] text-balance text-lg text-mute md:mb-10">
              A new number joins, 0.2 XLM is sent to it, and the proof shows up on Stellar.
            </p>
            <DemoVideo />
          </div>
        </section>

        {/* Features: the real main menu, as one big phone screen. */}
        <section id="features" className="px-[max(4vw,12px)] pt-24 md:pt-32">
          <div className="mx-auto max-w-[1240px] overflow-hidden rounded-[2rem] bg-lcd text-lcd-ink md:rounded-[2.75rem]">
            <div className="px-6 pb-8 pt-10 sm:px-10 md:px-14 md:pb-12 md:pt-16">
              <h2 className={`${H2} max-w-[15ch]`}>A dollar account in six menu options.</h2>
            </div>
            <ol className="pb-4 md:pb-8">
              {FEATURES.map(([key, title, text]) => (
                <li
                  key={key}
                  className="group grid grid-cols-[2.2rem_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1 border-t border-lcd-ink/20 px-6 py-5 transition-colors hover:bg-lcd-ink hover:text-lcd sm:px-10 md:grid-cols-[3.5rem_minmax(0,1fr)_minmax(0,1.15fr)] md:px-14 md:py-6"
                >
                  <span className="font-mono text-[1.3rem] font-semibold md:text-[1.7rem]" aria-hidden>{key}.</span>
                  <h3 className="font-mono text-[1.3rem] font-semibold leading-tight tracking-tight md:text-[1.7rem]">{title}</h3>
                  <p className="col-start-2 max-w-[46ch] md:col-start-3">{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="px-[max(5vw,16px)] pt-24 md:pt-32">
          <div className="mx-auto max-w-[1240px]">
            <h2 className={`${H2} max-w-[17ch]`}>From dialling to a confirmed payment.</h2>
            <ol className="mt-12 grid gap-x-5 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((s) => (
                <li key={s.title} className="flex flex-col">
                  <div className="rounded-[1.75rem] bg-gradient-to-br from-[#343639] to-[#17181a] p-3 shadow-[inset_0_1px_0_rgb(255_255_255/0.14)]">
                    <pre className="flex h-[218px] flex-col justify-between overflow-hidden whitespace-pre-wrap rounded-[1.1rem] bg-gradient-to-br from-[#d9e3cf] to-[#b9c7a8] p-4 font-mono text-[14px] leading-[1.45] text-lcd-ink">
                      <span>{s.screen}</span>
                      <span className="self-start rounded-md bg-lcd-ink px-2 py-0.5 text-[13px] font-semibold text-lcd">{s.key ?? code}</span>
                    </pre>
                  </div>
                  <h3 className="mt-6 text-[1.35rem] font-bold leading-tight tracking-tight">{s.title}</h3>
                  <p className="mt-2 max-w-[36ch] text-mute">{s.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Why USSD */}
        <section id="why" className="px-[max(5vw,16px)] pt-24 md:pt-32">
          <div className="mx-auto max-w-[1240px]">
            <h2 className={`${H2} max-w-[21ch]`}>
              Nigerians already know USSD. Millions still don&apos;t use mobile internet.
            </h2>
            <div className="mt-12 grid gap-px overflow-hidden rounded-[2rem] border border-line bg-line sm:grid-cols-2">
              {FIGURES.map((f) => (
                <div key={f.value} className="flex flex-col bg-panel p-7 md:p-10">
                  <p className="wide text-[clamp(4rem,9.5vw,8rem)] font-black leading-[0.85] tracking-[-0.05em]">{f.value}</p>
                  <p className="mt-7 max-w-[38ch] text-lg leading-snug">{f.text}</p>
                  <a href={f.href} target="_blank" rel="noreferrer" className="mt-auto inline-block pt-5 text-sm text-mute underline decoration-white/25 underline-offset-4 hover:text-ink">
                    {f.source}
                  </a>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Security */}
        <section id="security" className="px-[max(5vw,16px)] pt-24 md:pt-32">
          <div className="mx-auto grid max-w-[1240px] gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
            <div className="lg:sticky lg:top-28 lg:self-start">
              <h2 className={H2}>A short code outside. A real Stellar account inside.</h2>
              <p className="mt-6 max-w-[42ch] text-lg text-mute">
                Balances are read from Stellar each time, and a payment is only called successful once the network confirms it.
              </p>
            </div>
            <dl className="border-b border-line">
              {SECURITY.map(([title, text]) => (
                <div key={title} className="border-t border-line py-7">
                  <dt className="text-[1.35rem] font-bold leading-tight tracking-tight">{title}</dt>
                  <dd className="mt-2 max-w-[54ch] text-mute">{text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Closed beta */}
        <section id="beta" className="px-[max(4vw,12px)] pt-24 md:pt-32">
          <div className="mx-auto grid max-w-[1240px] gap-x-16 gap-y-10 rounded-[2rem] bg-[#c9143a] px-6 py-10 text-white sm:px-10 md:rounded-[2.75rem] md:px-14 md:py-16 lg:grid-cols-2">
            <div className="flex flex-col items-start">
              <h2 className={`${H2} max-w-[12ch]`}>Real dollars, by invitation.</h2>
              <p className="mt-6 max-w-[42ch] text-lg leading-snug">
                We are opening Sauki to a few people at a time while we test with real payments. To join, message @nofazechris on X and say how you would use it.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                {invite("inline-flex min-h-13 items-center rounded-full bg-white px-7 font-semibold text-[#0b0b0c] transition hover:bg-[#0b0b0c] hover:text-white")}
                <a href={RUN_URL} target="_blank" rel="noreferrer" className="inline-flex min-h-13 items-center rounded-full border border-white/50 px-7 font-semibold transition hover:bg-white hover:text-[#0b0b0c]">
                  Run it yourself
                </a>
              </div>
              <p className="mt-4 max-w-[46ch] text-sm">The button opens X. Share your phone number only in a private message, and never send anyone your PIN.</p>
            </div>
            <dl className="self-center">
              {LIMITS.map(([label, text]) => (
                <div key={label} className="border-t border-white/35 py-5 last:border-b">
                  <dt className="text-sm">{label}</dt>
                  <dd className="mt-1 text-[1.35rem] font-bold leading-tight tracking-tight">{text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Questions */}
        <section id="questions" className="px-[max(5vw,16px)] py-24 md:py-32">
          <div className="mx-auto grid max-w-[1240px] gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <h2 className={H2}>Questions</h2>
            <div className="border-b border-line">
              {questions(code, testnet).map(([q, a]) => (
                <details key={q} className="group border-t border-line">
                  <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-6 py-4 text-[1.2rem] font-bold leading-snug tracking-tight [&::-webkit-details-marker]:hidden">
                    {q}
                    <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0 text-signal transition-transform group-open:rotate-45" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden>
                      <path d="M10 3v14M3 10h14" />
                    </svg>
                  </summary>
                  <p className="max-w-[62ch] pb-7 text-mute">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <SiteFooter demo={demo} />
    </>
  );
}
