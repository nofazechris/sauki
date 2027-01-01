# Sauki

[![Checks](https://github.com/nofazechris/sauki/actions/workflows/checks.yml/badge.svg)](https://github.com/nofazechris/sauki/actions/workflows/checks.yml)

**Digital dollars on any phone in Nigeria. No app, no data, no smartphone.**

Sauki lets anyone with a basic mobile phone hold and send **USDC** and **XLM** on the **Stellar**
network by dialling a USSD code such as `*384*78#`. Each phone number gets its **own Stellar
account**. Payments go to another phone number or to any Stellar address. Every payment needs a
PIN, Sauki pays the network fee, and it only says "successful" once Stellar has confirmed it.

**[▶ Watch the demo video](https://youtu.be/k0iEq-2167E)** (2:37): a new account and a real 0.2 XLM payment, from dialling
the code to the proof on Stellar. It was recorded before Sauki began paying network fees and sending to new numbers;
both are in the [two-minute demo](#the-two-minute-demo).

**Website:** [sauki.xyz](https://sauki.xyz) ·
**Judges:** [run it with one command](#how-to-run) ·
**Beta invite:** [message me on X](https://x.com/nofazechris) ·
Built by [NoFazeChris](https://github.com/nofazechris) for **Stellar Hacks: Full Orbit 2026**

![Four real Sauki screens: confirming a free 5 USDC payment, the money waiting for a number that is not on Sauki, that number dialling in to find 5 USDC waiting, and the 5 USDC in its new account](docs/images/sauki-screens.png)

*Sending 5 USDC to a number that isn't on Sauki yet, and its owner collecting it. Real screens from the demo phone,
running on Stellar's test network.*

---

## The story

Nigeria is third in the world for grassroots crypto adoption, with about 38 billion dollars of
crypto activity in a single year. But there's a catch. To be part of it, you need a smartphone, an
app and internet. About 140 million Nigerians live where there's mobile internet and still don't
use it.

So how do Nigerians move money without internet? **They dial a code.** In 2025 they made over 669
million USSD transactions, up almost 21% in a year. No app. No data. The phone can be ten years old.

That led to one question: **what if sending digital dollars was that easy?**

That's Sauki. In Hausa, it means *ease*. You dial a code, pick a number, enter your PIN, and the
money moves. Behind that simple menu, your phone number has its own real account on Stellar, and
anyone can check the payment on a public explorer.

Every line was written during the hackathon; the first commit is from 16 December 2026. Sauki is now
online on Stellar's main network as an invite-only closed beta, and the whole project is open
source, so you can run it yourself with free test money.

> **Honest status (1 January 2027).** Sauki works with real money. On 26 December its first
> mainnet payment, 0.2 XLM from one phone number to another, was
> [confirmed on Stellar](https://stellar.expert/explorer/public/tx/af47b547ef32217d8ae7ab7ea1e57a98dda6dc462d7989cc5ecedcce0c1a4d8c).
> Three phone numbers have accounts there: two are mine, and the third belongs to the first outside
> user, who came from X and joined on 30 December. Two real payments have been made, both between my own numbers.
> Sending to a Nigerian number that hasn't joined works on Testnet for now, and mainnet is next ([roadmap](#roadmap)). `*384*78#` is a demo code: it works on
> Sauki's demo phone, and mobile networks don't answer it yet ([what's left](#whats-left-before-a-wider-launch)).

| | |
|---|---|
| **Network** | Stellar **mainnet** for the invite-only beta ([details](#closed-beta-on-mainnet)). The copy you run yourself uses Stellar's free test network |
| **Interface** | USSD menus, which work on every GSM phone, plus a demo phone in the browser that uses the same backend |
| **Market** | Nigeria (+234) first: about 200M mobile lines and 669M USSD banking transactions in 2025 ([research](docs/MARKET.md)) |
| **Code** | Next.js 16 + TypeScript (strict), PostgreSQL (Neon) + Drizzle, official Stellar SDK, 230 automated tests, run by GitHub on every push |

## Contents

- **The project:** [The story](#the-story) · [The problem](#the-problem) · [The solution](#the-solution) · [How it works for a user](#how-it-works-for-a-user) · [Why Stellar](#why-stellar) · [What's new in Sauki](#whats-new-in-sauki) · [Market: why Nigeria first](#market-why-nigeria-first) · [What is real and what is not](#what-is-real-and-what-is-not) · [Roadmap](#roadmap)
- **For judges:** [How to run](#how-to-run) · [Verify it on Stellar](#verify-it-on-stellar) · [Judging criteria map](#judging-criteria-map)
- **How it's built:** [Architecture](#architecture) · [How a payment works](#how-a-payment-works) · [Security model](#security-model) · [Closed beta on mainnet](#closed-beta-on-mainnet) · [Code quality and tests](#code-quality-and-tests) · [Hosting and a real gateway](#hosting-and-a-real-gateway) · [Project structure](#project-structure) · [Configuration reference](#configuration-reference) · [Licence](#licence)

---

## The problem

- **Most Nigerians can't use crypto apps.** About **140 million** people live under mobile
  broadband coverage but don't use mobile internet, mostly because smartphones and data cost too
  much (GSMA). Basic phones are the main device for **40% of Nigerian women**.
- **People want dollars.** Nigeria recorded about **$38.1 billion** of crypto activity in one year
  (July 2025 to June 2026) and ranks **third in the world** for grassroots adoption. In its 2025
  report, Chainalysis found that stablecoin inflows
  rise as the naira falls. But stablecoin wallets assume a smartphone and data.
- **Nigerians already know USSD.** Banks run USSD codes such as `*737#` and `*894#`. The
  CBN reports **669.55 million** USSD transactions in 2025, up 20.89%. People already know how
  to use them.

Sources and caveats: [docs/MARKET.md](docs/MARKET.md).

## The solution

Sauki puts a Stellar wallet behind a USSD menu.

- **Dial, choose, confirm with a PIN.** No app, no mobile data, no smartphone. USSD works on
  every GSM phone, including basic phones on 2G.
- **A real Stellar account for every number.** Sauki doesn't keep one shared wallet with
  balances in a database. Each user's money sits in their own account on the Stellar ledger, and
  balances are read live from the network.
- **Pay by phone number.** Send USDC or XLM to another Sauki user by typing their number, or to
  any Stellar address that doesn't need a memo (a friend's wallet, a merchant). Sauki pays the fee.
- **Pay people who haven't joined.** Send to any Nigerian number (+234). The money waits on Stellar until
  its owner dials in, and returns to you after 7 days if they don't. This is on Testnet as of now.
- **Get paid from anywhere.** Anyone can send USDC or XLM to a user's Stellar address. Sauki
  detects the deposit and shows it in the user's history.
- **Built for real money.** PIN lockouts, single-use signing approvals, duplicate-payment
  protection, confirmation before "success", invite-only beta access, send limits, and wallet
  keys encrypted on the server for the mainnet beta, with Google Cloud KMS support built for
  the next step.

## How it works for a user

### The menu (real screens from the app)

Every screen fits USSD's 182-character limit and uses plain ASCII. A test checks this for every
screen the test suite produces.

```
*384*78#
└─ Welcome to Sauki
   ├─ (5.00 USDC waiting for you!)    (only if someone has sent this number money)
   ├─ 1. Create account ─ confirm number ─ choose PIN ─ repeat PIN ─ wallet created on Stellar
   ├─ 2. Login ─ PIN
   │   └─ Welcome back
   │      ├─ 1. Check balance            (live from Stellar: USDC and XLM)
   │      ├─ 2. Send money
   │      │   ├─ 1. To phone number      ─ number ─ "Send to registered user +234 *** *** 9876?"
   │      │   │                            (not on Sauki yet? the money waits 7 days for them: Testnet)
   │      │   └─ 2. To Stellar wallet address ─ G… address
   │      │       └─ asset (USDC / XLM) ─ amount ─ summary with fee ─ PIN ─ result + Ref
   │      ├─ 3. Receive money            (your address, or your phone number)
   │      ├─ 4. Transaction history      (sent, received and deposits, with Stellar refs)
   │      ├─ 5. My wallet address        (the full address, which fits one screen)
   │      └─ 6. Account settings         (account details, change PIN, log out)
   └─ 3. Help
```

### A payment, screen by screen

```
Confirm payment            Enter your PIN to confirm:     Payment successful.
Send 10.00 USDC                                           10.00 USDC to +234 *** *** 9876
To +234 *** *** 9876                                      Ref: 6fc2c269ba855484886...
Network fee: free, paid by Sauki                          (the full 64-character Stellar hash)
1. Confirm
2. Cancel
```

The recipient's number is masked so a stranger can't learn a full number by guessing. "Payment
successful" only appears after Stellar confirms the transaction. If the network is slow, the
user sees that the payment is awaiting confirmation, and the background job settles it.

## Why Stellar

| Need | What Stellar gives |
|---|---|
| Small payments must be free for the user | **Fee-bump transactions** let Sauki pay the fee of a payment signed by the user's own key: normally **0.00002 XLM**, a tiny fraction of a cent. When Stellar is busy Sauki offers up to 0.01 XLM so the payment still goes through |
| Money must be able to reach someone with no account yet | **Claimable balances** hold it on the ledger with two rules Stellar enforces: only the recipient can take it for 7 days, then only the sender. **Sponsored reserves** mean the sender locks no XLM for it |
| USSD sessions last about 3 minutes | Transactions **settle in about 5 seconds**, so the user sees the result in the same session |
| People want dollars, not volatile coins | **Circle's USDC** is issued natively on Stellar |
| Each user needs their own wallet | Accounts are cheap to open: Sauki opens each with 2 to 3 XLM, which covers the reserves and the USDC trustline |
| Later: cash in and cash out in naira | Stellar's **anchor** network (SEP-24) is the standard route; see the [roadmap](#roadmap) |

## What's new in Sauki

- **Send dollars to a Nigerian number that isn't on Sauki yet** *(Testnet today, mainnet next)*. You type any
  +234 number. If its owner hasn't joined, the money waits for them on Stellar as a claimable balance.
  They dial `*384*78#`, see "5.00 USDC waiting for you!", choose a PIN, and it lands in their new
  account. If they don't join within 7 days, it goes back to the sender. The ledger enforces both
  halves, and the money never passes through an account of Sauki's. [See it on Stellar](#verify-it-on-stellar).
- **No fees, and no XLM needed to send dollars.** Sauki pays the Stellar fee of every payment with a
  fee-bump transaction. The user's own key still signs the payment, and the account that pays the
  fee can't change it. Someone holding only USDC can send all of it.
- **A dollar balance you can look up.** Each phone number has its own Stellar account holding
  Circle's USDC. Anyone can check a balance or payment on a public explorer, not only in Sauki.
- **The final answer in the same session.** Stellar settles in about 5 seconds, so the caller hears
  "successful" only after the ledger confirms it, before the USSD session ends.
- **Signing designed for USSD.** The network can repeat a request or drop a call halfway. Every
  payment needs a fresh PIN proof and a single-use approval tied to one exact transaction, so a
  repeated request can't pay twice.
- **Open source, and one command to run.** Any team or aggregator can read it, test it and connect
  its own short code.

## Market: why Nigeria first

| Fact | Figure | Source |
|---|---|---|
| Active mobile lines | about 200 million (Sept 2026) | NCC |
| Covered by mobile broadband but not using it | about 140 million people | GSMA |
| USSD banking transactions | 669.55 million in 2025, +20.89% | CBN 2025 Annual Report, as reported |
| Crypto activity | about $38.1 billion (Jul 2025 – Jun 2026), third in the world for grassroots adoption | Chainalysis 2026 |
| Adults financially excluded | 21% | EFInA 2026 |

Links to every source are in [docs/MARKET.md](docs/MARKET.md).

### Who is it for, and would they use it?

**It is for Nigerians who already pay by dialling a code:** traders, transport workers, farmers and small shop
owners; families receiving money from abroad who want to hold dollars instead of a falling naira; and people with a
basic phone or no data.

| Why they would use it | What supports it |
|---|---|
| **They already do this.** Sauki asks for no new habit, only a different code | 669.55 million USSD banking transactions in 2025, up 20.89% |
| **They want dollars.** | Small and medium stablecoin inflows rise as the naira falls (Chainalysis) |
| **It works on the phone they have.** Most dollar wallets need a smartphone and data | About 140 million people have coverage but don't use mobile internet |
| **Nothing to buy first.** No app, no XLM and no Stellar fee. A USSD session may cost about ₦6.98 of airtime | The [two-minute demo](#the-two-minute-demo) shows it from the first dial |
| **Each payment can bring a new user.** Money sent to a Nigerian number that isn't on Sauki gives its owner a reason to dial | [Working on Testnet](#verify-it-on-stellar) as of now, mainnet next |

**How big it can get:** if 1 in 100 of those 140 million people used Sauki, that would be 1.4 million wallets. That
is arithmetic to show the size of the gap, not a forecast.

**What would hold it back:** turning naira into dollars and back isn't built yet, and it is what most users will ask
for. It is on the [roadmap](#roadmap) through Stellar's licensed anchors.

**Why Nigeria first:** the habit (USSD payments), the need (dollar savings) and the size
(one of Africa's two largest crypto markets) meet in one country. Ghana, Kenya and South Africa use USSD too;
adding a country is a small change in [src/server/phone/countries.ts](src/server/phone/countries.ts).

**What it costs:**

| Cost | Amount | Who pays |
|---|---|---|
| Sending a payment | 0.00002 XLM, less than ₦0.01 | Sauki. The sender pays nothing |
| Holding a payment for a new number (Testnet) | 1 XLM set aside while it waits, then released | Sauki. At most 3 waiting payments for each sender |
| A USSD session | About ₦6.98, the rate set for bank USSD | The caller's airtime, if networks apply that rate |
| Opening a wallet | 2 to 3 XLM, about ₦330 to ₦500 in December 2026 | Sauki. Most of it stays in the user's account as Stellar's reserve |

**Known risks:** USSD session fees (₦6.98 per banking session, now charged to airtime), getting a
short code approved for a crypto service, Nigeria's digital-asset rules, SIM-swap fraud (PINs and
lockouts help), and cash in / cash out, which is out of scope for this MVP. All are covered with
sources in [docs/MARKET.md](docs/MARKET.md).

## What is real and what is not

| Part | Status |
|---|---|
| Stellar accounts, trustlines, payments, deposits | **Real** Stellar transactions, confirmed on Horizon. Links for [both networks](#verify-it-on-stellar) |
| Network fees paid by Sauki | **Real**, and switched on for both networks since 31 December 2026. [Proven on Testnet](#verify-it-on-stellar); nobody has made a mainnet payment since then, so there is no mainnet example yet |
| Sending to a number that isn't on Sauki | **Real, on Testnet as of now, and for Nigerian numbers (+234) only.** Numbers from other countries are refused and no money moves. On mainnet the beta is invite-only, so Sauki refuses the payment and says the number isn't registered |
| Who holds the keys | **Sauki does, for its users.** A basic phone can't store a key, so the server keeps each one encrypted and signs only after the right PIN. See the [security model](#security-model) |
| Balances and history | **Real**: balances read live from Stellar; history from the database and Stellar's payment feed |
| USSD menus and engine | **Real**: the same code serves the browser simulator and the gateway webhook |
| Demo phone in the browser | A **stand-in for the phone network**, so you choose the phone number. Open to everyone on Testnet; on mainnet it is locked with a private key for the team |
| "Get test funds" button | A **Testnet-only helper**: a throwaway outside wallet sends Testnet XLM and DEX-bought test USDC. It refuses to run on mainnet |
| USSD short code | **Not live yet.** The gateway adapter is built, but no aggregator is contracted; `*384*78#` is a placeholder |
| Signer | Testnet: **development signer** (encrypted keys in the database, clearly labelled, refuses mainnet). Mainnet beta: **server-encrypted signer** (same design, its own table and master key, allowed only with the closed-beta rules). Later: **Google Cloud KMS signer**, built and tested against a KMS stand-in that signs with real keys, but not yet run against a real Google account |
| Mainnet | **Online, invite-only.** The site, its database and the Stellar mainnet connection are live, the first account was opened on 21 December 2026, and the [first real payment](https://stellar.expert/explorer/public/tx/af47b547ef32217d8ae7ab7ea1e57a98dda6dc462d7989cc5ecedcce0c1a4d8c) was confirmed on 26 December 2026. See [what's left](#whats-left-before-a-wider-launch) |
| Cash in / cash out in naira | **Out of scope** for this MVP |

## Roadmap

1. **Sending to any Nigerian number on mainnet.** It works on Testnet today. What's left is the sign-up rule for
   someone who has been sent money but has no invite, and a mainnet test with small amounts.
2. **Open the closed beta** to invited users with a live short code.
3. **Google Cloud KMS** for every wallet before any public launch.
4. **Cash in and cash out** through licensed Stellar anchors (SEP-24), so users can turn naira
   into USDC and back.
5. **More countries** where USSD is common: Ghana, Kenya, South Africa.
6. **SMS receipts** for incoming payments, and a text to people who have money waiting.
7. **Resetting a forgotten PIN** with an identity check. Today a user can change a PIN they know, but
   nobody can reset one that is lost.

---

## How to run

**Judges, start here.** You get a phone in your browser, two phone numbers and free test money. You
don't need a wallet, a sign-up, a Nigerian SIM, a database server or any secret.

You need Node.js 22.12 or newer and an internet connection, because Sauki makes real transactions on
Stellar's test network (Testnet), where the money is free.

```bash
git clone https://github.com/nofazechris/sauki.git && cd sauki && npm install
```

```bash
npm run demo
```

Then open **http://localhost:3000/demo**. If something else is using port 3000, the app picks the next free one and
prints it as "Local", for example `http://localhost:3001`; use that address instead.

`npm run demo` does two things: it writes `.env.local` (a new signing key, a new Testnet funding
account paid for by Stellar's Friendbot, and a local in-process PostgreSQL database), then starts
the app. Secrets stay in that git-ignored file and are never printed. Run it again any time; it
keeps existing values.

| Page | What it is |
|---|---|
| http://localhost:3000/demo | The USSD demo phone, drawn as an iPhone |
| http://localhost:3000/phone | The same phone full screen, for opening on a real phone |
| http://localhost:3000 | Landing page |
| http://localhost:3000/api/health | Database and Stellar connection status |

**Environment variables:** none to set by hand. To use [Neon](https://neon.tech) instead of the
local database, put its address in `DATABASE_URL` in `.env.local` and run `npm run db:migrate`.
Every setting is listed in the [configuration reference](#configuration-reference).

### The two-minute demo

1. With `npm run demo` running, open http://localhost:3000/demo. It shows
   two people, Amina and Tunde, with phone numbers made just for your browser. Click **Amina**,
   enter `*384*78#` on the phone and press the green button. Reply `1`, then `1` for Yes, and set
   PIN `2580`. A Stellar account is created
   for her number.
2. Click **Tunde** and register the same way with PIN `7391`.
3. Choose Amina and press **Get test funds**. A separate "outside" Testnet wallet sends her real
   Testnet XLM, plus USDC bought on Stellar's Testnet DEX (Circle's test USDC).
4. Dial as Amina: `2` login, PIN, `2` Send money, `1` To phone number, Tunde's number, `1` Yes,
   `1` USDC, `10`, `1` Confirm, PIN. You'll see **Payment successful** with a Stellar reference.
   Click **View on explorer** to open it on stellar.expert.
5. Dial as Tunde: `1` Check balance shows 10 USDC. `4` Transaction history shows the payment.
6. Send money to someone who has never used Sauki: dial as Amina and send `5` USDC to any other
   Nigerian number, such as `08121239876`. Type that number in the box on the demo page and dial.
   It says **5.00 USDC waiting for you!** Create the account, and the money moves into it.
7. Change a PIN: `6` Account settings, `2` Change PIN. Choose the new PIN twice, then enter the current one to save it.

`npm run demo:reset` wipes the local demo database (it refuses to touch a Neon database).

### Dial without the browser

The demo phone is only one way in. `npm run ussd` is a phone in your terminal that calls the same
webhook a mobile network's USSD gateway would call (`POST /api/ussd/form`, with a shared secret).
With the app running, open a second terminal:

```bash
npm run ussd
```

Type each reply and press Enter. To dial as someone else, or to send the replies in one go:

```bash
npm run ussd -- 08121239876 1 1 7391 7391
```

If the app is on another port, say so first:

```bash
USSD_URL=http://localhost:3001/api/ussd/form npm run ussd
```

### Checks

```bash
npm run typecheck
```

```bash
npm run lint
```

```bash
npm test
```

```bash
npm run test:testnet
```

`npm test` runs 230 tests with no network and no database server. `npm run test:testnet` is
opt-in: it creates real Testnet wallets and runs the whole demo story, printing explorer links.

## Verify it on Stellar

**On mainnet, with real money.** The first real payment was made from an iPhone on 26 December 2026, and a payment
back the other way followed on 28 December. Both of those numbers belong to the builder. The third account belongs to
the first outside user, who came from X:

| What | Transaction |
|---|---|
| **First account opened for a phone number** (21 December): one transaction creates the account with 2 XLM and adds the USDC trustline, signed by the funding account and the **user's own key** | [`3f793bfb…d46f`](https://stellar.expert/explorer/public/tx/3f793bfb0d1808245521b13e4f5940bb53fa6e13d4d15df01ded70f91971d46f) |
| **Second account opened for a phone number** (25 December), the same way | [`90731f4c…b600`](https://stellar.expert/explorer/public/tx/90731f4c12aa21d6a77e9f8213bab848bfef366d8a478c3e9a7bc02edafeb600) |
| **First outside user's account** (30 December), the same way | [`5794d514…271b`](https://stellar.expert/explorer/public/tx/5794d51409fa932dcd2137f93a72ee9ea9518fc23a0e5d9ddff70b0b07ed271b) |
| **Payment by phone number**: 0.2 XLM from one user's own account to another's, for a network fee of 0.0000251 XLM | [`af47b547…4d8c`](https://stellar.expert/explorer/public/tx/af47b547ef32217d8ae7ab7ea1e57a98dda6dc462d7989cc5ecedcce0c1a4d8c) |
| **Payment back the other way** (28 December): 0.5 XLM from the second user's own account to the first, for a network fee of 0.00001 XLM | [`974572f3…28cd`](https://stellar.expert/explorer/public/tx/974572f3c14d7fdadd3b52e58b7c3d2d5d030f436d204c14ee08418f1f8f28cd) |

Those two payments were made while senders still paid their own network fee. Since 31 December the live site has Sauki
pay it; no mainnet payment has been made since that change, so the proof of it is on Testnet, below.

```bash
curl https://horizon.stellar.org/transactions/af47b547ef32217d8ae7ab7ea1e57a98dda6dc462d7989cc5ecedcce0c1a4d8c
```

On an explorer you may also see transfers of 0.0001 XLM to these accounts. They are not from Sauki. They are spam from
lookalike addresses that copy the first and last characters of a real one, hoping someone pastes the wrong address.

**On Testnet, with free test money: the newest features.** Made by `npm run test:testnet` on 31 December 2026, with its
own test USDC:

| What | Transaction |
|---|---|
| **Fee paid by Sauki**: 10 USDC from user A to user B. The fee account is Sauki's, the payment's source is A's own account | [`21a6574c…1211`](https://stellar.expert/explorer/testnet/tx/21a6574c4645873f9bddc0206fe6c6cf004693ab312dedab4115acfff06b1211) |
| **Sent to a number that isn't on Sauki**: 5 USDC set aside on the ledger | [`c774e090…ae69`](https://stellar.expert/explorer/testnet/tx/c774e0909d9bf9dfbd973d120d224ab9768bef1e1eaf21b60e4cbe257b89ae69) |
| **Its owner joined**: the 5 USDC moves into their new account | [`89c6b872…641f`](https://stellar.expert/explorer/testnet/tx/89c6b872a939ecae67f84b022fc17f2bbb76dcde17256fa9343202e66f6c641f) |
| **Sent to a number whose owner never joined**: 3 USDC set aside, with a 15-second wait instead of 7 days | [`7a29caa3…8eec`](https://stellar.expert/explorer/testnet/tx/7a29caa30fe3f70f408b4df1d72693bcec9b90dc541fca36f46cb0f62e0e8eec) |
| **It came back**: the 3 USDC returns to the sender | [`463fd7a2…a3d0`](https://stellar.expert/explorer/testnet/tx/463fd7a2d449940dd24fe6314455e94c3b3f3f7751cb12b3357dddde5421a3d0) |

**Checked again from a fresh copy.** On 1 January 2027 this public repository was cloned into an empty folder and run.
The install, type check, lint, every test, the production build and `npm run test:testnet` passed. These three came
from the [terminal phone](#dial-without-the-browser), which uses the same webhook a mobile network would call:

| What | Transaction |
|---|---|
| **Payment by phone number**: 10 USDC, with the fee paid by Sauki | [`8680d9b5…f552`](https://stellar.expert/explorer/testnet/tx/8680d9b51721d028d12c83ed927f5a3aff76d1c91d798daba76305d30404f552) |
| **Sent to a number that isn't on Sauki**: 5 USDC set aside | [`d6ed8b99…c0f5`](https://stellar.expert/explorer/testnet/tx/d6ed8b99b72e9b54adacea017396535bc653650bf7d902667b1180af9d7dc0f5) |
| **Its owner dialled in and joined**: the 5 USDC moved into the new account 10 seconds after it was sent | [`df3a1b2f…098b`](https://stellar.expert/explorer/testnet/tx/df3a1b2f92cf22a7f091bb206fd9a5f05f72c25a91fff639deed35997f6a098b) |

**On Testnet: the first version.** These are real Testnet transactions made by Sauki's code on 16 December 2026, all confirmed
`successful` on Horizon. The last row was made on 19 December 2026 on a hosted copy that has since been
retired. The first four came from the automated live demo story
(`npm run test:testnet`), which uses its own test USDC issuer. The fifth came from clicking
through the browser demo.

| What | Transaction |
|---|---|
| **Wallet created for a phone number**: one transaction with `create_account` (3 XLM, paid by Sauki's funding account) and `change_trust` for USDC (signed by the **user's own key**) | [`794174aa…5dd5d8`](https://stellar.expert/explorer/testnet/tx/794174aa81f7949d10eede6110a8b30cd2f55ce7585ffc828569790ba59dd5d8) |
| **Deposit from an outside wallet**: 5 XLM and 50 test USDC sent to the user's address, then detected by the deposit monitor | [`f099f7d8…e07474`](https://stellar.expert/explorer/testnet/tx/f099f7d84fec7f634f6c200036ccb4070a7058d13bcf88fcb07982e2e6e07474) |
| **Payment by phone number**: 10 USDC from user A's account to user B's account | [`6fc2c269…5d74`](https://stellar.expert/explorer/testnet/tx/6fc2c269ba85548488614d71d7908d1b493efa831657d3fec0f600c20d8d5d74) |
| **Payment to an outside Stellar address**: 1 XLM | [`3306adde…c23f`](https://stellar.expert/explorer/testnet/tx/3306adde2699b1843d027c331894b7b59b094669f1a8fb59c26ce45eea10c23f) |
| **Browser demo payment**: 2.5 XLM between two numbers registered in `/demo` | [`f335ce2c…5950`](https://stellar.expert/explorer/testnet/tx/f335ce2c42d9509b960af8c7c8d7e81ae5e69c0118cd5955bd59c32966165950) |
| **Hosted copy payment**: 1.5 XLM between two numbers registered on it | [`56154b49…3bf0`](https://stellar.expert/explorer/testnet/tx/56154b49a4369fe72ebe708813cca773f6506befb7dfcd45a3f9219ac44d3bf0) |

Each payment's source is the **sender's own account** (for example
`GDABJYZDKYO2MXSHTKAT7V7PY5FSKCV46HMRKK6WASOXD5NN3YCQVMUZ`), not a shared Sauki wallet. To check
one yourself:

```bash
curl https://horizon-testnet.stellar.org/transactions/6fc2c269ba85548488614d71d7908d1b493efa831657d3fec0f600c20d8d5d74
```

Stellar resets Testnet a few times a year. If these links stop working, run
`npm run test:testnet` to make fresh ones; it prints an explorer link for each step.

## Judging criteria map

| Criterion | Where to look |
|---|---|
| **Working product** | [One command to run](#how-to-run), a [terminal phone](#dial-without-the-browser) on the real gateway webhook, [verified Testnet transactions](#verify-it-on-stellar), the `/demo` simulator, the [two-minute demo](#the-two-minute-demo), the [demo video](https://youtu.be/k0iEq-2167E), `npm run test:testnet`, and two [real-money payments on mainnet](#verify-it-on-stellar) |
| **Innovation** | [What's new in Sauki](#whats-new-in-sauki): dollars sent to a number that hasn't joined yet, network fees paid by Sauki, a checkable Stellar account per phone number, the confirmed result in the same USSD session |
| **Market fit** | [Who it is for and why they would use it](#who-is-it-for-and-would-they-use-it), [Nigeria research](#market-why-nigeria-first) with sources, what it costs, and a [closed-beta plan](#closed-beta-on-mainnet) with an invite list and limits |
| **Code quality** | Strict TypeScript, [230 tests run on every push](#code-quality-and-tests), a [guide for developers](CONTRIBUTING.md), the [security model](#security-model), [failure handling](#how-a-payment-works) |

---

## Architecture

```mermaid
flowchart LR
  Phone[Any GSM phone] -->|USSD| GW[Mobile network +<br/>USSD aggregator]
  Browser[Browser simulator /demo] -->|HTTP| SimAPI[/api/simulator/]
  GW -->|webhook + shared secret| UssdAPI[/api/ussd/form/]
  subgraph server [Sauki server, Next.js]
    UssdAPI --> Adapter[Provider adapter]
    Adapter --> Engine[USSD engine<br/>state machine]
    SimAPI --> Engine
    Engine --> Services[Services<br/>registration · PIN auth · balances<br/>payments · history · beta access]
    Services --> Signer[[WalletSigner<br/>encrypted keys or Google Cloud KMS]]
    Services --> Gateway[Stellar gateway]
    Jobs[Background job every 20 s<br/>deposits · pending payments · old sessions] --> Gateway
  end
  Services --> DB[(PostgreSQL<br/>Neon)]
  Jobs --> DB
  Signer -.->|later: sign hash| KMS[(Google Cloud KMS<br/>one Ed25519 key per wallet)]
  Gateway -->|Horizon API| Stellar[(Stellar network)]
```

Design rules the code enforces:

- **One engine for every channel.** The browser simulator and the real gateway webhook call the
  same engine and services. Only the HTTP adapter differs.
- **One Stellar account per user.** The funding account only pays to open accounts, pays network fees
  and lends the reserve for a payment that is waiting for its recipient. The signing policy stops it
  from sending payments, so it can never act as a shared wallet.
- **Balances come from Stellar.** The database stores users, history and sessions, never
  balances.
- **USSD state lives in PostgreSQL**, so any server instance can answer the next screen and a
  restart doesn't lose a session. Sessions expire after 180 seconds.
- **The signer is an interface.** Payment logic never sees key material. Testnet uses a clearly
  labelled development signer. The mainnet beta uses the server-encrypted signer under strict
  rules, and Google Cloud KMS is built for the next step. The app refuses to start on mainnet
  with the development signer.
- **No extra services.** One Next.js app and one PostgreSQL database. The background job runs
  inside the same server process. On Vercel, which pauses the app between requests, the same
  settling work runs right after each USSD answer instead.

Key files:

| Area | File |
|---|---|
| USSD engine and menus | [src/server/ussd/engine.ts](src/server/ussd/engine.ts), [src/server/ussd/flows/](src/server/ussd/flows/) |
| Payments | [src/server/payments/payment-service.ts](src/server/payments/payment-service.ts) |
| Fees paid by Sauki | [src/server/stellar/sponsored-fee.ts](src/server/stellar/sponsored-fee.ts) |
| Money waiting for a new number | [src/server/payments/waiting-payments.ts](src/server/payments/waiting-payments.ts) |
| Deposit detection | [src/server/deposits/deposit-monitor.ts](src/server/deposits/deposit-monitor.ts) |
| Wallet creation and trustlines | [src/server/wallets/provisioning.ts](src/server/wallets/provisioning.ts) |
| Signing approvals and policy | [src/server/signing/authorization.ts](src/server/signing/authorization.ts), [src/server/signing/policy.ts](src/server/signing/policy.ts) |
| Google Cloud KMS signer | [src/server/signing/gcp-kms.ts](src/server/signing/gcp-kms.ts) |
| PINs | [src/server/auth/](src/server/auth/) |
| Stellar access | [src/server/stellar/gateway.ts](src/server/stellar/gateway.ts) |
| Settings and mainnet checks | [src/server/config/env.ts](src/server/config/env.ts) |
| Database schema | [src/server/db/schema.ts](src/server/db/schema.ts), [drizzle/](drizzle/) |

## How a payment works

```mermaid
sequenceDiagram
  participant U as User (USSD)
  participant E as USSD engine
  participant P as PaymentService
  participant DB as PostgreSQL
  participant S as Signer
  participant H as Stellar Horizon
  U->>E: amount, Confirm, PIN
  E->>E: verify PIN (Argon2id), get a single-use PIN proof
  E->>P: send(request, idempotency key, PIN proof)
  P->>DB: reserve the payment row (unique per user + key)
  P->>DB: check beta limits (the 24-hour total includes this row)
  P->>H: live checks: balance, reserve, recipient account and trustline
  P->>P: build transaction (fee cap, 60 s time limit)
  P->>S: sign with a single-use approval bound to this transaction hash
  S->>S: check purpose policy and key owner, then sign
  P->>S: wrap it in a fee-bump paid by the funding account (fee capped)
  P->>DB: store the transaction hash
  P->>H: submit
  H-->>P: confirmed
  P->>DB: mark successful
  P-->>U: "Payment successful. Ref: …"
```

What happens when things go wrong:

| Situation | Result |
|---|---|
| The same confirmation arrives twice (network retry, double press) | The second request returns the first result. A unique database constraint on (user, idempotency key) allows only one payment, even when both arrive at once |
| The session drops before the result is shown, and the sender dials again | **Transaction history** shows the real result: OK, Failed (safe to retry) or Pending (wait). If they start another payment instead, Sauki warns them while an earlier payment is still pending, or when the same payment went through in the last 10 minutes |
| Not enough USDC or XLM | Refused before signing, with "No money was moved." |
| Sauki's funding account can't pay the network fee | The payment fails with "No money was moved." The user is never charged instead |
| The recipient isn't on Sauki (Testnet) | The money waits on Stellar for 7 days. When its owner joins, it moves into their account. If that is cut off halfway, Sauki looks the attempt up by hash before trying again. After 7 days it goes back to the sender |
| The recipient joins while the sender is still confirming | Refused with "They have just joined Sauki", so the sender can pay their account directly |
| Recipient is a Sauki user without a USDC trustline | Sauki adds it automatically: the funding account pays the fee, the recipient's own key signs |
| Recipient is an outside wallet without a USDC trustline | Refused with a clear message |
| Horizon times out or the result is unknown | The payment stays **pending**, never "successful". The background job checks Stellar by hash. If the transaction's time limit has passed and it isn't on the ledger, it's marked failed: "Payment was not confirmed in time and has been cancelled. No money was moved." |
| Stellar unreachable before submission | "The Stellar network is unavailable. No money was moved. Please try again later." |
| Above a closed-beta limit | Refused before signing |

## Security model

Rules the code follows, all covered by tests:

- **No plaintext PINs or private keys** in the database, logs, browser, API responses or Git.
  PINs are hashed with **Argon2id**. A PIN must be 4–6 digits, and easy PINs (`0000`, `1234`,
  `9876`) are refused.
- **PIN lockout.** 3 wrong PINs lock the account for 30 minutes (configurable). Failed attempts
  are counted atomically in the database, so parallel guesses can't get around the limit.
- **A PIN for every payment.** A correct PIN produces a **single-use proof that expires after 2
  minutes**. Payment signing uses up that proof. A forged, reused or expired proof, or one
  belonging to another user, is refused.
- **Changing a PIN** needs the current PIN at the moment it is saved, with the same attempt limit,
  and closes the user's other open sessions. A phone left open at the menu isn't enough.
- **Single-use signing approvals.** Every signature needs an approval that lasts 60 seconds, can
  be used once, and is **bound to the exact transaction hash**. Hand-made approval objects are
  refused.
- **An operation policy for each purpose.** Wallet setup approvals may only create an account or
  add a trustline. Only approvals to pay, or to set money aside for a new number, may move money out,
  and both need the PIN proof. An approval to collect waiting money can only add to the wallet. The
  funding account may only create accounts, pay capped fees on transactions a user has signed, and
  lend a reserve.
- **Key ownership.** The signer checks that the key belongs to the user the approval was issued
  for.
- **Keys never leave the signer.** The rest of the app only sees public keys. The encrypted-key
  signers keep each key AES-256-GCM encrypted under a master key held only in the server's
  secret settings, bound to its own address so a copied ciphertext won't decrypt. With the
  Google Cloud KMS signer, private keys never leave Google, and every signature KMS returns is
  checked against the user's Stellar address before Sauki uses it.
- **USSD sessions never store PINs.** While a user chooses a PIN, only its Argon2id hash is kept
  between screens. Writing anything PIN-like or key-like into a session is rejected.
- **Gateway authentication.** The USSD webhook refuses all requests until a shared secret is
  configured, and then requires it.
- **The browser simulator is a Testnet tool.** It lets you type any phone number, so it is on by
  default only on Testnet. The app **refuses to start on mainnet** with it turned on unless it is
  locked behind a private access key and sign-up is invite-only, which is how the team records
  its mainnet demo. On a real network the phone number comes from the mobile operator.
- **Every visitor gets their own test numbers.** The Testnet demo makes two random Nigerian
  numbers for each browser, so judges and testers never share accounts or lock each other out.
- **Settings are checked at startup.** Error messages name the bad setting but never print its
  value.
- **Audit log.** Registrations, logins, failed PINs, lockouts, wallet creation, trustlines,
  payments and deposits are recorded, with secrets removed.

## Closed beta on mainnet

Sauki is online on Stellar mainnet as a **small invite-only beta** for real USDC and XLM, with
limits small enough that a mistake costs little. These rails are built and tested:

| Rail | What it does | Setting |
|---|---|---|
| **Invite list** | Only listed numbers can create an account. Others hear "Sauki is in closed beta. This number is not on the invite list yet." before choosing a PIN. Existing accounts are unaffected | `REGISTRATION_ACCESS`, `BETA_INVITED_NUMBERS` |
| **Send limits** | Per payment and per rolling 24 hours, for each account and asset. Pending payments count, failed ones don't. The check runs after the payment is recorded, so two payments sent at once can't both get under the limit | `LIMIT_USDC_PER_PAYMENT`, `LIMIT_USDC_DAILY`, `LIMIT_XLM_PER_PAYMENT`, `LIMIT_XLM_DAILY` |
| **Personal links** | `npm run phone:invite` makes a private link to the locked phone for one beta user. Its key works for that number only, while the number is on the invite list. It is derived from the operator's key (HMAC-SHA256), so nothing extra is stored | `SIMULATOR_ACCESS_KEY` |
| **Mainnet defaults** | On mainnet, sign-up is invite-only and the limits are 25 per payment and 100 per day for each asset, unless set otherwise | automatic |
| **Mainnet refusals** | The app won't start on mainnet with the Testnet signer, without a gateway secret, or with the browser simulator on unless it is locked by `SIMULATOR_ACCESS_KEY` | automatic |
| **Server-encrypted signer** (beta) | Wallet keys encrypted on the server in their own table, under their own master key. On mainnet it runs only with written risk acceptance (`MAINNET_KEY_RISK_ACCEPTED`), invite-only sign-up, and every limit set and capped at 100 per payment and 500 per day | `SIGNER_PROVIDER=server-encrypted`, `npm run setup:mainnet` |
| **Google Cloud KMS signer** (later) | One Ed25519 key inside Google Cloud KMS for each wallet, and one for the funding account. Private keys never leave Google. All the checks above still run before KMS is asked to sign | `SIGNER_PROVIDER=gcp-kms` ([setup](docs/GOOGLE-KMS.md)) |
| **Landing page** | On mainnet it asks for an invite and never links to the locked demo phone | automatic |

**How keys are protected, honestly:** Sauki is custodial: it holds each user's key, because a basic
phone can't. Google Cloud KMS is the target. It keeps every user's key
inside Google and costs about $0.06 per key per month
([pricing](https://cloud.google.com/kms/pricing)), but opening a Google Cloud billing account
from Nigeria asked for a $30 prepayment. So the beta starts with the **server-encrypted
signer**: anyone who obtained both the database and the master key could move every wallet's
funds. That is why the app only allows it on mainnet with invite-only sign-up and small, capped
limits, and why moving to KMS comes before any public launch. The trade-off is explained in
[docs/CLOSED-BETA.md](docs/CLOSED-BETA.md).

**Want to join?** Message [@nofazechris on X](https://x.com/nofazechris) and say how you would use
Sauki. Share your phone number only in a private message, and never send anyone your PIN.

### What's left before a wider launch

1. A live USSD short code. The app's side is built and tested. Africa's Talking offers a channel on
   a shared code that already runs on MTN, Airtel, Glo and 9mobile for ₦53,750 a month plus VAT,
   and asks for a certificate of incorporation
   ([its Nigeria page](https://help.africastalking.com/en/articles/2298228-how-do-i-get-a-ussd-code-in-nigeria)). Until
   then invited users reach mainnet through a [private link](#closed-beta-on-mainnet) to the locked
   demo phone.
2. Later, before any public launch: Google Cloud KMS ([steps](docs/GOOGLE-KMS.md)).
3. Alerts for failed payments and a low funding balance.
4. A legal check. Nigeria's SEC published draft digital-asset rules in August 2026. A team-only
   beta is low risk; a public one needs legal advice or a licensed partner.

Full checklist: [docs/CLOSED-BETA.md](docs/CLOSED-BETA.md).

## Code quality and tests

- **Strict TypeScript** throughout, with no `any` and no unused variables; settings validated with zod at startup.
- **Lint rules that protect payments.** A forgotten `await`, a result nobody handled, or key code imported from the wrong
  folder fails the build on GitHub.
- **Easy to build on.** [CONTRIBUTING.md](CONTRIBUTING.md) shows where to add a screen, a USSD provider, a country or a
  way to hold keys, and the rules that protect money.
- **230 automated tests** that run in seconds with no network. An in-process PostgreSQL (PGlite)
  runs the real migrations, and an in-memory Stellar ledger checks signatures, reserves,
  trustlines and fees.
- **Opt-in live tests** against real Stellar Testnet (`npm run test:testnet`) and real Google
  Cloud KMS (`npm run test:kms`).

| Test file | Tests | Covers |
|---|---|---|
| [tests/ussd-engine.test.ts](tests/ussd-engine.test.ts) | 42 | Every menu, changing a PIN (weak, repeated, wrong and locked out), the "could pay twice" warnings, back and cancel, session expiry, the closed-beta refusal, the 182-character limit on every screen |
| [tests/pin.test.ts](tests/pin.test.ts) | 25 | PIN rules, Argon2id, lockouts, parallel wrong guesses |
| [tests/waiting-payments.test.ts](tests/waiting-payments.test.ts) | 17 | Money sent to a number that isn't on Sauki: Nigerian numbers only, waiting, collected on joining, returned after 7 days, cut-off and repeated claims, and what the keys refuse to sign |
| [tests/payments.test.ts](tests/payments.test.ts) | 22 | Phone and address payments, fees charged to Sauki and never the user, duplicates (including parallel ones), balances, trustline repair, network failures, pending → settled, expiry, beta limits, deposits, the full demo story |
| [tests/signing.test.ts](tests/signing.test.ts) | 22 | Approvals, replay, wrong transaction, forged PIN proofs, purpose policy, key ownership, Testnet and mainnet keys kept apart |
| [tests/env.test.ts](tests/env.test.ts) | 20 | Settings validation, secrets never echoed, every mainnet refusal and closed-beta rule |
| [tests/phone.test.ts](tests/phone.test.ts) | 15 | Nigerian number formats; other countries refused |
| [tests/registration.test.ts](tests/registration.test.ts) | 14 | Registration, duplicates, slow wallet creation, the invite list |
| [tests/sessions-auth.test.ts](tests/sessions-auth.test.ts) | 13 | Sessions, login, nothing secret stored in a session |
| [tests/gateway-results.test.ts](tests/gateway-results.test.ts) | 3 | How Stellar's answers are read when Sauki pays the fee: the user's own reason, an empty funding account, addresses that need a memo |
| [tests/gateway-route.test.ts](tests/gateway-route.test.ts) | 2 | The gateway webhook refuses callers without the secret, unknown providers and incomplete requests |
| [tests/demo-phone-access.test.ts](tests/demo-phone-access.test.ts) | 5 | A beta user's private link opens the phone for their number only, and ends when they leave the invite list |
| [tests/shared-secret.test.ts](tests/shared-secret.test.ts) | 2 | Gateway secret and demo access key accept only the exact value |
| [tests/gcp-kms-signer.test.ts](tests/gcp-kms-signer.test.ts) | 9 | The KMS signer with real Ed25519 signatures, bad KMS signatures, funding-account checks |
| [tests/provisioning.test.ts](tests/provisioning.test.ts) | 10 | Wallet creation in one transaction, retries, simultaneous sign-ups, audit |
| [tests/schema.test.ts](tests/schema.test.ts) | 7 | Database constraints |
| [tests/testnet-faucet.test.ts](tests/testnet-faucet.test.ts) | 2 | The test-funds helper refuses mainnet |
| [tests/live/](tests/live/) | 3 | Real Testnet wallets and payments; real Google Cloud KMS |

## Hosting and a real gateway

### Putting your own Testnet copy online

For Vercel and Neon: run `npm run setup:dev -- .env.online`, add your
Neon address to that file, import the repository in Vercel and paste the file into *Environment
Variables*. [vercel.json](vercel.json) applies the database migrations on each deploy and runs the
app in Ohio (`cle1`); change the region if your database is elsewhere.

### Connecting a real USSD gateway

`POST /api/ussd/form` accepts the form-encoded format used by African aggregators such as Africa's
Talking (`sessionId`, `phoneNumber`, `text` with inputs joined by `*`) and answers `CON …` (more
to come) or `END …` (session over). It refuses every request until `USSD_WEBHOOK_SECRET` is set;
the gateway must send it as the `x-ussd-secret` header or `?secret=`. A different provider needs
only a small adapter in [src/server/ussd/adapters.ts](src/server/ussd/adapters.ts); the menus and
services stay the same.

## Project structure

```
src/
  app/                      Next.js pages and HTTP routes
    page.tsx                Landing page
    demo/page.tsx           USSD phone simulator (/demo)
    phone/page.tsx          The same phone full screen, for a real phone (/phone)
    api/ussd/[provider]/    Gateway webhook (form adapter at /api/ussd/form)
    api/simulator/          Simulator endpoint (same engine) and Testnet test funds
    api/health/             Database and Horizon status
  server/                   All business logic (never sent to the browser)
    ussd/                   Engine, menus (onboarding, main, send), text limits, adapters
    payments/               PaymentService, money waiting for new numbers, beta limits, outcomes
    deposits/               Deposit monitor (Horizon payments feed)
    wallets/                Wallet creation and USDC trustlines
    signing/                Approvals, policy, encrypted-key signers, Google Cloud KMS signer
    auth/                   PIN rules, Argon2id, lockouts, PIN proofs, sessions
    users/ beta/ phone/     Registration, invite list, Nigerian number handling
    balances/ history/      Live balances, transaction history
    stellar/                Horizon gateway, network and USDC settings
    config/                 Validated settings and mainnet refusals
    db/                     Drizzle schema and database client
    audit/                  Audit log
    jobs.ts                 Background job (deposits, pending and waiting payments, old sessions)
drizzle/                    SQL migrations
scripts/                    ussd (terminal phone), setup:dev, setup:mainnet, check:mainnet, db:migrate, demo:reset, kms:address
tests/                      Unit and database tests, plus opt-in live tests
docs/                       Market research, demo script, closed beta, Google KMS, build plan
```

Other documents:

- [CONTRIBUTING.md](CONTRIBUTING.md): how to change and extend Sauki
- [docs/MARKET.md](docs/MARKET.md): Nigeria market research with sources
- [docs/DEMO.md](docs/DEMO.md): demo video script
- [docs/CLOSED-BETA.md](docs/CLOSED-BETA.md): mainnet closed-beta checklist
- [docs/GOOGLE-KMS.md](docs/GOOGLE-KMS.md): Google Cloud KMS setup
- [docs/PLAN.md](docs/PLAN.md): the build plan, database design and technical risks

## Configuration reference

Every setting is documented in [.env.example](.env.example). The main ones:

| Setting | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | required | Neon `postgres://…`, or `pglite:.pglite` for local development |
| `STELLAR_NETWORK` | `testnet` | `testnet` or `public` (mainnet) |
| `SIGNER_PROVIDER` | `dev-testnet` | `dev-testnet` (Testnet only), `server-encrypted` (mainnet closed beta) or `gcp-kms` |
| `SERVER_SIGNER_MASTER_KEY`, `MAINNET_KEY_RISK_ACCEPTED` | none | Server-encrypted signer; see [docs/CLOSED-BETA.md](docs/CLOSED-BETA.md) |
| `GCP_KMS_KEY_RING`, `GCP_KMS_PLATFORM_KEY_VERSION`, `PLATFORM_PUBLIC_KEY` | none | Google Cloud KMS signer ([setup](docs/GOOGLE-KMS.md)) |
| `PLATFORM_FUNDING_SECRET` | none | Funding account key (on mainnet only with the server-encrypted signer's closed-beta rules) |
| `WALLET_STARTING_BALANCE_XLM` | `3` | XLM each new wallet starts with |
| `PIN_MAX_ATTEMPTS`, `PIN_LOCKOUT_MINUTES` | `3`, `30` | PIN lockout |
| `USSD_WEBHOOK_SECRET` | none | Shared secret the gateway must send (required on mainnet) |
| `SIMULATOR_ENABLED` | on for Testnet only | Browser simulator (on mainnet only with an access key) |
| `SIMULATOR_ACCESS_KEY` | none | Private key the demo page asks for; required for the simulator on mainnet |
| `REGISTRATION_ACCESS`, `BETA_INVITED_NUMBERS` | open on Testnet, invite-only on mainnet | Closed-beta invite list |
| `LIMIT_USDC_PER_PAYMENT`, `LIMIT_USDC_DAILY`, `LIMIT_XLM_PER_PAYMENT`, `LIMIT_XLM_DAILY` | none on Testnet; 25 and 100 on mainnet | Send limits |
| `BACKGROUND_POLL_SECONDS` | `20` | How often deposits and pending payments are checked |

### Note for macOS external drives

Working from an ExFAT/FAT drive makes macOS create `._*` files beside every file. Git,
TypeScript, Vitest and ESLint ignore them; if a tool trips on one, run
`npm run clean:appledouble`.

## Licence

[MIT](LICENSE)
