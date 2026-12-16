# Sauki — Implementation Plan

This is the pre-build plan required by the master build instructions (section 8).
It is kept up to date as stages complete; see the "Status" column in section 5.

## 1. Repository assessment (2026-12-16)

| Item | Finding |
|---|---|
| Existing code | None. `SAUKI/` was empty: no framework, schema, env config or Stellar code. |
| Decision | Initialise a new project with the PRD stack. Nothing to preserve. |
| Toolchain | Node 22.24, npm 10.9, git 2.50. pnpm not installed, so npm is used. |
| Disk | The project lives on an **ExFAT** external drive. Symlinks work, but macOS writes an AppleDouble `._<name>` file beside every file it creates. All tools (TypeScript, Vitest, ESLint, git) are configured to ignore `._*`. Run `npm run clean:appledouble` if a stray one causes trouble. |
| Package names | The product is called Sauki; the npm package is `sauki` (lowercase, as npm requires). |

## 2. Folder structure

```
src/
  app/                        Next.js App Router (UI + HTTP route handlers only)
    api/health/route.ts       Liveness: database + Horizon reachability
    api/ussd/[provider]/      (Stage 3) USSD gateway webhook -> adapter -> engine
    api/simulator/            (Stage 3) Browser simulator endpoint -> same engine
    page.tsx                  Landing page
    demo/page.tsx             Browser USSD simulator page (/demo)
  server/                     All business logic. Never imported by client components.
    config/env.ts             Zod-validated environment; fails fast at startup
    db/schema.ts              Drizzle schema (single source of truth)
    db/client.ts              Neon (postgres.js) connection
    db/types.ts               Driver-agnostic `AppDatabase` type
    stellar/network.ts        Network passphrase, Horizon URL, asset definitions
    stellar/gateway.ts        Typed wrapper around Horizon (load, submit, confirm)
    stellar/errors.ts         Horizon result codes -> typed domain errors
    signing/types.ts          `WalletSigner` interface + signing authorisation
    signing/dev-signer.ts     Testnet-only encrypted-key signer (isolated)
    signing/crypto.ts         AES-256-GCM key wrapping
    signing/platform.ts       Platform funding-account signer (provisioning only)
    signing/index.ts          Factory: picks the signer from env, refuses unsafe combos
    wallets/provisioning.ts   Create + fund account and add USDC trustline atomically
    audit/audit.ts            Audit event writer (redacts secrets)
    users/ auth/ phone/       (Stage 2) registration, PIN hashing, phone normalisation
    payments/ deposits/       (Stage 4) payment validation, submission, monitoring
    ussd/                     (Stage 3) provider-independent menu state machine
drizzle/                      Generated SQL migrations (committed)
scripts/                      setup-dev-secrets, migrate, verify-testnet
tests/                        Vitest suites (unit + DB-in-process + opt-in live Testnet)
docs/                         PLAN.md (this file), MARKET.md, DEMO.md, CLOSED-BETA.md, GOOGLE-KMS.md
```

## 3. Architecture

```mermaid
flowchart LR
  Phone[Basic phone] -->|USSD| GW[USSD gateway<br/>provider TBD]
  Sim[Browser USSD simulator] -->|HTTP| SimAPI[/api/simulator/]
  GW -->|webhook| UssdAPI[/api/ussd/:provider/]
  subgraph Next.js server
    UssdAPI --> Adapter[Provider adapter]
    SimAPI --> Engine
    Adapter --> Engine[USSD menu engine<br/>state machine]
    Engine --> Services[Domain services<br/>users · auth · wallets · payments · history]
    Services --> Signer[[WalletSigner interface]]
    Services --> Gateway[Stellar gateway]
    Monitor[Deposit monitor] --> Gateway
  end
  Services --> DB[(Neon PostgreSQL)]
  Monitor --> DB
  Signer -.dev only.-> Keys[(dev_signer_keys<br/>AES-256-GCM encrypted)]
  Gateway -->|Horizon API| Stellar[(Stellar Testnet)]
```

Key rules the architecture enforces:

- The simulator and the real USSD webhook both call the **same** menu engine and services.
- Every user gets their **own** Stellar account. The platform funding account only pays for
  account creation and reserves; it never holds user balances.
- Balances shown to users are read from Horizon; the database stores history, not balances.
- Signing goes through `WalletSigner`. A signature needs a short-lived `SigningAuthorization`
  that only the PIN-verification path (or wallet provisioning) can issue.
- The dev signer refuses to start unless `STELLAR_NETWORK=testnet`.
- A payment is only `successful` after Horizon returns the transaction as applied.

## 4. Database schema plan

PRD section 16 tables, plus the columns needed to meet the security and idempotency rules.

| Table | Columns (PRD + additions) | Constraints / indexes |
|---|---|---|
| `users` | id, phone_number (E.164), country_code (ISO-2), pin_hash, stellar_public_key, account_status, **failed_pin_attempts, locked_until**, created_at, updated_at | unique phone_number, unique stellar_public_key |
| `wallets` | id, user_id, stellar_public_key, network, provisioning_status, **last_error, deposit_cursor**, created_at, updated_at | unique user_id, unique stellar_public_key, FK users |
| `transactions` | id, user_id, recipient_user_id, transaction_type, asset_code, asset_issuer, amount numeric(20,7), destination_address, **source_address, stellar_operation_id, failure_reason, submitted_at, confirmed_at**, stellar_transaction_hash, status, idempotency_key, created_at, updated_at | unique (user_id, idempotency_key), unique stellar_operation_id, index on user_id / recipient_user_id + created_at, FKs |
| `ussd_sessions` | id, phone_number, session_id, current_state, session_data (jsonb, never PINs), **provider, user_id**, expires_at, created_at, updated_at | unique (provider, session_id), index expires_at |
| `audit_events` | id, user_id, event_type, metadata (jsonb, redacted), created_at | index (user_id, created_at) |
| `dev_signer_keys` | public_key, encrypted_secret, key_version, created_at | **dev signer only**; secret is AES-256-GCM ciphertext, never plaintext |

Enums: `account_status` (pending_wallet, active, locked, suspended), `provisioning_status`
(pending, active, failed), `transaction_type` (send_phone, send_external, deposit),
`transaction_status` (pending, successful, failed), `stellar_network` (testnet, public).

## 5. Milestones

| Stage | Scope | Done when | Status |
|---|---|---|---|
| 1 Foundation | Project, env validation, Drizzle schema + migration, Neon client, Stellar gateway, signer abstraction, wallet provisioning | Typecheck + tests pass; a real Testnet wallet is provisioned with a USDC trustline | **Done** (2026-12-16) |
| 2 Registration & auth | Phone normalisation (Nigeria only since 2026-12-16; UK/US and other African markets dropped for launch), registration, Argon2id PINs, attempt limits/lockout, sessions | Two users can register; wrong PINs lock the account | **Done** (2026-12-16) |
| 3 USSD | Engine + menus from PRD §6–§12, provider adapter, browser simulator | Full menu tree works in the simulator against the real backend | **Done** (2026-12-16) |
| 4 Payments | Balances, trustlines, phone + external sends, idempotency, confirmation, deposit monitor | Demo story (PRD §21) works on Testnet with verifiable hashes | **Done** (2026-12-16) |
| 5 Polish | Error copy, security review, tests, UI polish, README, demo script | Another developer can clone, configure and run the demo | **In progress**: landing page, demo page, README and demo script done |
| 6 Closed beta | Invite list, send limits, mainnet refusals, Google Cloud KMS signer | Mainnet beta with invited users | **Code done** (2026-12-16); needs Google Cloud, short code, hosting |

## 6. Technical risks

| Risk | Impact | Mitigation |
|---|---|---|
| Testnet USDC is hard to obtain | Demo step "external wallet sends USDC" blocked | Use Circle's Testnet faucet for the external demo wallet; issuer is configurable via env. Documented in README. |
| Testnet resets (roughly quarterly) | All accounts and the funding account vanish | `setup-dev-secrets` recreates the funding account; provisioning can re-run per user. |
| Friendbot rate limits / outages | Funding account setup fails | Fund one platform account once, then create users from it with `createAccount`. |
| Dev signer stores encrypted keys in the same DB | Not acceptable for production | Labelled Testnet-only, refuses `public` network; `WalletSigner` interface lets a KMS/HSM signer replace it. |
| USSD sessions are short (~180s, ~182 chars/screen) | Long flows time out | Short menus, compact addresses (`GABC…WXYZ` + paging), session state stored in DB. |
| Horizon submit timeouts | Unknown transaction outcome | Every tx has timebounds; on timeout poll by hash until timebounds expire before marking failed. |
| Concurrent USSD requests double-send | Duplicate payments | Idempotency key per confirmed summary + unique constraint + row lock on the session. |
| No gateway provider chosen | Cannot test on real phones | Provider-independent adapter; Africa's Talking-style form payload supported first as a reference. |
| ExFAT drive writes `._*` files | Tooling parses junk files | Ignored everywhere; cleanup script provided. |
| No Neon URL yet | Cannot run against the real DB | Tests use PGlite (in-process Postgres) with the same migrations; Neon is only needed to run the app. |
| ~~`issueSigningAuthorization` is importable by any server module~~ | — | **Resolved in Stage 2**: payment authorisations burn a single-use PIN proof that only `PinService` can mint (WeakSet-tracked, 2-minute expiry), hand-built authorisations are refused, and the signer checks the key is that user's wallet. |
| PIN confirmation spans two USSD requests | The first PIN must survive between requests | Only its Argon2id hash is kept in `session_data.pendingPinHash` (same protection as `users.pin_hash`); any other PIN-like key is rejected on write. |
| USSD gateways time out after a few seconds | Wallet creation (~5 s) may not fit in one screen | Registration waits up to 20 s, then answers "wallet being set up"; `ensureWallet` finishes it later. Stage 3 sets the wait to fit the gateway. |
