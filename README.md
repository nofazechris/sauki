# Sauki

USSD payments on Stellar: hold and send USDC and XLM from any Nigerian phone by dialling a short code.

Send and receive digital dollars (USDC) and XLM on the Stellar network from any mobile phone, using USSD.
No smartphone, app or mobile data needed. Built for **Stellar Hacks: Full Orbit 2026**.

> **Testnet only.** All assets are Stellar Testnet test tokens with no value. The wallet signer in this
> repository is a clearly labelled **development signer** and is not production key custody.

**USSD is the interface. Stellar is the settlement network. The backend connects the two.**
Every registered user gets their own Stellar account; there is no shared wallet.

## Status

| Stage | What | State |
|---|---|---|
| 1 Foundation | Env validation, Drizzle schema + migrations, Neon client, Stellar gateway, signing abstraction, wallet provisioning | ✅ Done, tested, verified on Testnet |
| 2 Registration & auth | Phone normalisation (Nigeria only), registration, Argon2id PINs, lockouts, USSD sessions, PIN-gated payment signing | ✅ Done, tested |
| 3 USSD menus + browser simulator | Full PRD menu tree, provider-independent gateway adapter, browser simulator on the same engine | ✅ Done, tested, run in a browser |
| 4 Payments + deposit monitoring | XLM/USDC sends to phone numbers and Stellar addresses, idempotency, confirmation before success, USDC trustline repair, deposit detection, pending-payment settlement | ✅ Done, tested, demo story verified on Testnet |
| 5 Polish, docs, demo | | ⏳ Next |

The full plan, architecture diagram, schema and risks are in [docs/PLAN.md](docs/PLAN.md).

### Real vs mocked today

| Component | State |
|---|---|
| Wallet provisioning (account + USDC trustline) | **Real** Stellar Testnet transactions |
| Database | **Real** PostgreSQL schema; Neon in the app, in-process PGlite in tests |
| Signing | **Development signer** (Testnet-only, AES-256-GCM encrypted keys). Production needs a KMS/HSM signer behind the same `WalletSigner` interface |
| USSD menus + simulator | **Real**: the simulator calls the same engine and services as the gateway webhook |
| Balances, wallet address, history | **Real**: balances read live from Horizon; history from the database |
| Sending money | **Real** Stellar Testnet payments from the sender's own account, signed only after a fresh PIN check. Reported successful only once Horizon confirms the transaction; otherwise "pending" until the background job settles it |
| Deposits from external wallets | **Real**: read from Horizon's confirmed payments feed every `BACKGROUND_POLL_SECONDS` (default 20) and when history is opened |
| Markets | **Nigeria only** for launch (+234). Other African markets can be added in `src/server/phone/countries.ts`. Market research: [docs/MARKET.md](docs/MARKET.md) |
| Test funds button | **Testnet-only demo helper**: a throwaway "external wallet" sends real Testnet XLM, plus Circle test USDC bought on the Testnet DEX, to a registered number. Disabled whenever the simulator is off or the network isn't Testnet |
| USSD gateway | Reference form-encoded adapter at `POST /api/ussd/form`; no provider contracted. Refuses requests until `USSD_WEBHOOK_SECRET` is set |

## Closed beta on mainnet

Not live yet. The invite list, per-account send limits, mainnet safety checks and a Google
Cloud KMS signer ([docs/GOOGLE-KMS.md](docs/GOOGLE-KMS.md)) are built and tested; the Google
Cloud account, a live USSD code and hosting are still needed. See
[docs/CLOSED-BETA.md](docs/CLOSED-BETA.md).

## Requirements

- Node.js 22.12 or newer, npm
- A free [Neon](https://neon.tech) PostgreSQL database

## Setup

```bash
npm install
npm run setup:dev        # creates .env.local, generates the signer key, creates + funds a Testnet platform account
# paste your Neon connection string into DATABASE_URL in .env.local
npm run db:migrate       # applies ./drizzle migrations to Neon
npm run dev              # http://localhost:3000 landing page, /demo the USSD simulator, /api/health status
```

No Neon yet? Set `DATABASE_URL=pglite:.pglite` to use an in-process Postgres stored in `./.pglite`
(migrations run automatically; development only).

`setup:dev` writes secrets to `.env.local` only (git-ignored) and never prints them. All variables are
documented in [.env.example](.env.example).

## Checks

```bash
npm run typecheck
npm run lint
npm test                 # unit + database tests (no network, no Neon needed)
npm run test:testnet     # opt-in: real Testnet wallets + the full demo story (deposit, phone payment, external payment); prints explorer links
```

## Using the simulator

Open http://localhost:3000/demo (or click **Try the demo** on the landing page). Pick a demo person (or type
any Nigerian number into the phone's screen) and press the green key. Choose `1` to create an account and set a PIN, then
dial again and choose `2` to log in. Press **Get test funds** to receive Testnet XLM and USDC, then send to a
second registered number. The simulator stands in for the mobile network, so you choose the phone number; it
is enabled by default on Testnet only (`SIMULATOR_ENABLED`).

Recording a demo video: follow [docs/DEMO.md](docs/DEMO.md). `npm run demo:reset` wipes the local PGlite
demo database (it refuses to touch Neon).

## Connecting a USSD gateway

`POST /api/ussd/form` accepts the form-encoded format used by many African aggregators (`sessionId`,
`phoneNumber`, `text` with inputs joined by `*`) and replies `CON …` / `END …`. Set `USSD_WEBHOOK_SECRET` and
configure the gateway to send it as the `x-ussd-secret` header (or `?secret=`). Other providers need a small
adapter in `src/server/ussd/adapters.ts`; menus and services do not change.

## Verifying on Stellar Testnet

Each provisioned wallet is created by one transaction containing `createAccount` (paid by the platform
funding account) and `changeTrust` for USDC (signed by the user's own key). `npm run test:testnet` prints a
`stellar.expert` link for each; you can also query Horizon directly:

```bash
curl https://horizon-testnet.stellar.org/transactions/<hash>
curl https://horizon-testnet.stellar.org/accounts/<G...address>
```

## Security model (summary)

- No plaintext PINs or private keys in the database, logs, browser or API responses. PINs are Argon2id-hashed;
  3 wrong PINs lock the account for 30 minutes (configurable), and attempts are counted atomically.
- Payment signatures require a single-use proof that the PIN was verified within the last 2 minutes.
- User keys are generated inside the signer; the rest of the app only ever sees public keys.
- Every signature needs a short-lived, single-use authorisation bound to the exact transaction hash, and the
  signer checks the operations match the purpose (provisioning, trustline, payment).
- The platform funding account may only create accounts and pay fees; it cannot send payments.
- The dev signer refuses to start unless `STELLAR_NETWORK=testnet`.

## Development note: ExFAT drives

On macOS, working from an ExFAT/FAT drive creates `._*` AppleDouble files next to every file. They are
ignored by git, TypeScript, Vitest and ESLint. If a tool trips on one, run `npm run clean:appledouble`.
