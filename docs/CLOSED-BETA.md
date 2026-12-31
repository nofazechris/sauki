# Sauki closed beta on Stellar mainnet

Goal: a small group of invited Nigerian numbers uses Sauki with real USDC and XLM, with
limits small enough that a mistake costs little.

Status (2026-12-31): the closed beta is online. Three phone numbers have accounts: two are the
builder's own, and the third belongs to the first outside user, who came from X and joined on 30 December. Its
[first real payment](https://stellar.expert/explorer/public/tx/af47b547ef32217d8ae7ab7ea1e57a98dda6dc462d7989cc5ecedcce0c1a4d8c)
was confirmed on 26 December 2026. What's left is a live USSD short code. Until
there is one, the browser demo phone can run on mainnet only behind a private access key
(`SIMULATOR_ACCESS_KEY`), and only invited numbers can sign up, because the demo phone lets its
user type any number. That is enough to record a real mainnet demo.

## How wallet keys are protected on mainnet

Decided on 2026-12-17: Google Cloud KMS needs a $30 prepayment, so the beta starts with the
**server-encrypted signer** and moves to KMS later.

- Each wallet's key is encrypted with AES-256-GCM and stored in its own table
  (`server_signer_keys`). The master key that unlocks them, `SERVER_SIGNER_MASTER_KEY`, lives
  only in the hosting provider's secret settings, never in the database or Git. It must differ
  from the Testnet key, so Testnet and mainnet keys can never mix.
- Every other protection still applies: a fresh PIN for every payment, single-use approvals
  bound to one transaction, the purpose policy, the key-ownership check and PIN lockouts.
- **The risk:** anyone who gets both the database and the master key can move every wallet's
  funds. KMS removes that risk because keys never leave Google.

Because of that risk, the app refuses to start on mainnet with this signer unless:

| Rule | Why |
|---|---|
| `MAINNET_KEY_RISK_ACCEPTED=keys-encrypted-on-server` | The operator has read this section and accepts the risk in writing |
| Registration is invite-only | Only trusted people hold wallets |
| Every send limit is set, at most 100 per payment and 500 per day for each asset (defaults 25 and 100) | Even a full compromise can only move small amounts |
| A gateway secret is set, and the browser demo phone is off or locked by `SIMULATOR_ACCESS_KEY` | The mobile network decides which number is calling; the demo phone only opens for whoever holds the key |

Moving to Google Cloud KMS later ([GOOGLE-KMS.md](GOOGLE-KMS.md)) needs a small migration
that isn't built yet: the app uses one wallet signer at a time, so beta wallets made with the
server-encrypted signer must have their funds moved to new KMS wallets (or both signers must
run side by side for a while) before the switch.

## Built and tested

| Rail | What it does | Setting |
|---|---|---|
| Invite list | Only listed numbers can create an account. Others hear "Sauki is in closed beta" before choosing a PIN. Existing accounts are unaffected. | `REGISTRATION_ACCESS`, `BETA_INVITED_NUMBERS` |
| Send limits | Per-payment and rolling 24-hour limits per account and asset. Pending payments count, failed ones don't. Checked after the payment is recorded, so two payments sent at once cannot both slip under the limit. Refused before anything is signed. | `LIMIT_USDC_PER_PAYMENT`, `LIMIT_USDC_DAILY`, `LIMIT_XLM_PER_PAYMENT`, `LIMIT_XLM_DAILY` |
| Mainnet defaults | On mainnet, registration is invite-only and limits are 25 per payment, 100 per day for each asset, unless set otherwise. | (automatic) |
| Mainnet refusals | The app refuses mainnet with the Testnet-only signer, with the browser simulator on and no access key, without a gateway secret, and (for the server-encrypted signer) without the rules above. | (automatic) |
| Server-encrypted signer | Encrypted keys in their own table under their own master key, with the rules above. | `SIGNER_PROVIDER=server-encrypted` |
| Google Cloud KMS signer | One KMS key per wallet; keys never leave Google. Ready for when the $30 prepayment is possible. | `SIGNER_PROVIDER=gcp-kms`, see [GOOGLE-KMS.md](GOOGLE-KMS.md) |
| Landing page | On mainnet it asks for an invite and hides the demo links. | (automatic) |

## Steps to launch

1. **Create the mainnet settings.**

   ```bash
   npm run setup:mainnet
   ```

   It writes `.env.mainnet` (git-ignored, readable only by you) with a new master key, a new
   funding account and a gateway secret, and prints the funding account's public address.
   It never prints a secret.
2. **Fund the funding account.** Send XLM to that address from an exchange or wallet: about
   2 XLM for its own reserve and fees, plus 2 XLM for each person you invite. Run
   `npm run setup:mainnet` again to see the live balance.
3. **Accept the risk.** After reading the section above, set
   `MAINNET_KEY_RISK_ACCEPTED=keys-encrypted-on-server` in `.env.mainnet`.
4. **Invite list.** Put the beta numbers in `BETA_INVITED_NUMBERS`.
5. **Live USSD code.** Not needed for the team's own trial, which uses the demo phone locked by
   `SIMULATOR_ACCESS_KEY`. Before inviting anyone else, get a short code from an aggregator (for example Africa's Talking) on
   MTN, Airtel, Glo and 9mobile, pointed at `/api/ussd/form` with the gateway secret. Test on
   the aggregator's sandbox first.
6. **Hosting and database.** Create a **separate** database for mainnet (a second database in the
   same Neon project is enough), never the Testnet one, and put its address in `DATABASE_URL`. Check everything before going online (it only reads, and
   prints no secrets):

   ```bash
   npm run check:mainnet
   ```

   Then in Vercel: *Add New → Project*, import this repository,
   open *Environment Variables*, paste the contents of `.env.mainnet`, and deploy.
   [vercel.json](../vercel.json) creates the database tables during the build. On Vercel, payments
   are settled after each USSD answer and deposits are picked up when their owner opens the history.
   Open `/demo` on the new site and type `SIMULATOR_ACCESS_KEY` to unlock the phone.
   To use it full screen on your own phone, run `npm run phone:link` and point the camera at the code.
   It holds the access key, so never film or share it.

   **Letting a beta user in.** Run `npm run phone:invite` and type their number. For a new number it
   copies the full invite list with theirs added: paste it over `BETA_INVITED_NUMBERS` in Vercel and
   redeploy. When the site accepts the number, it copies a message with their private link. That
   link's key works for their number only. The list is remembered in `.env.beta-numbers`, which is
   never committed. To end a link, remove the number from that file and from Vercel, then redeploy.
   Never give anyone `SIMULATOR_ACCESS_KEY`: it opens every number.
7. **Monitoring.** Watch for failed payments, a low funding balance and repeated PIN lockouts.
   Audit events are already recorded.
8. **Legal check.** Holding user funds may fall under SEC and CBN digital-asset rules (see
   [MARKET.md](MARKET.md)). A team-only beta is low risk; take legal advice before inviting
   the public.

## Decisions for Chris

- Who is on the invite list, and how many people (this sets the XLM needed).
- Whether the default limits (25 per payment, 100 per day) are right.
- Which USSD aggregator to apply to, and the budget for the code.
- ~~Where to host~~: https://sauki.xyz on Vercel and Neon, the only public site
  (decided 2026-12-20).
- ~~How to protect keys~~: server-encrypted signer for the beta, Google Cloud KMS later
  (decided 2026-12-17).

No USSD short code has been bought yet.
