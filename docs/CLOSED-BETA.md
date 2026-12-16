# Sauki closed beta on Stellar mainnet

Goal: a small group of invited Nigerian numbers uses Sauki with real USDC and XLM, with
limits small enough that a mistake costs little.

Status (2026-12-16): the app-side safety rails are built and tested. Mainnet cannot be
switched on yet, on purpose: the server refuses to start on mainnet until the items under
"Still to build" exist.

## Built and tested

| Rail | What it does | Setting |
| --- | --- | --- |
| Invite list | Only listed numbers can create an account. Others hear "Sauki is in closed beta" before choosing a PIN. Existing accounts are unaffected. | `REGISTRATION_ACCESS`, `BETA_INVITED_NUMBERS` |
| Send limits | Per-payment and rolling 24-hour limits per account and asset. Pending payments count, failed ones don't. Checked after the payment is recorded, so two payments sent at once cannot both slip under the limit. Refused before anything is signed. | `LIMIT_USDC_PER_PAYMENT`, `LIMIT_USDC_DAILY`, `LIMIT_XLM_PER_PAYMENT`, `LIMIT_XLM_DAILY` |
| Mainnet defaults | On mainnet, registration is invite-only and limits are 25 per payment, 100 per day for each asset, unless set otherwise. | (automatic) |
| Mainnet refusals | The config refuses mainnet with the browser simulator on (anyone could type any number), without a gateway secret, or with the Testnet-only signer. | (automatic) |
| Landing page | On mainnet it says "Closed beta" instead of "Testnet" and hides the demo links. | (automatic) |

## Still to build

1. **Production signer.** The current signer keeps encrypted keys with a master key in the
   environment and is Testnet-only by design. For mainnet, the master key should live in a
   cloud key service so the app server never holds it in plain form. Options:
   - Each user's Stellar key stays encrypted in Postgres (as today), but it is wrapped by a
     key held in AWS KMS or Google Cloud KMS. Only the signer can unwrap a key, briefly, for
     one approved signing. This is cheap (one cloud key in total) and fits the current code.
   - One cloud key per user. Both clouds now sign Ed25519, the curve Stellar uses
     ([AWS KMS, Nov 2025](https://aws.amazon.com/about-aws/whats-new/2025/11/aws-kms-edwards-curve-digital-signature-algorithm);
     [Google Cloud KMS algorithms](https://docs.cloud.google.com/kms/docs/digital-signatures)),
     so keys never leave the cloud. This is stronger, but costs per key per month (check
     current pricing) and adds a network call to every payment.
   Recommendation: start with the first option for a closed beta, and move to the second
   if Sauki grows.
2. **Live USSD code.** A real short code from an aggregator (for example Africa's Talking)
   on MTN, Airtel, Glo and 9mobile. The network supplies the caller's number, which is what
   makes accounts safe. Testing on the aggregator's sandbox comes first.
3. **Hosting and database.** A public HTTPS server for the gateway webhook and a Neon
   Postgres database. The background job (deposits, pending payments) needs a server that
   stays running.
4. **Mainnet funding account.** Each new wallet is opened with 3 XLM by default (account and
   USDC trustline reserves plus fees). Fund it for the number of invites plus a margin.
5. **Monitoring.** Alerts for failed payments, a low funding balance and repeated PIN
   lockouts. Audit events are already recorded.
6. **Legal check.** Holding user funds may fall under SEC and CBN digital-asset rules (see
   [MARKET.md](MARKET.md)). A team-only beta is low risk; take legal advice before inviting
   the public.

## Decisions for Chris

- Who is on the invite list, and how many people (this sets the funding needed).
- Whether the default limits (25 per payment, 100 per day) are right.
- Which cloud to use for the signer: AWS or Google Cloud.
- Which USSD aggregator to apply to, and the budget for the code.
- Where to host: Render (connected to Claude here) or another host.

Nothing above has been created, bought or deployed.
