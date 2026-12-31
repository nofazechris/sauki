# Google Cloud KMS signer

Sauki's production signer. Every wallet gets its own Ed25519 key inside Google Cloud KMS,
and so does the platform funding account. Private keys never leave Google: Sauki sends a
transaction hash, KMS returns a signature, and Sauki checks that signature before attaching
it. The database holds only each key's name and Stellar address.

Before KMS is asked to sign, Sauki runs the same checks as before: a single-use authorisation
bound to that exact transaction, a fresh PIN check for payments, the operation policy (the
funding account can only create accounts, pay fees and lend reserves), and the user's ownership of the key.

Code: `src/server/signing/gcp-kms.ts` (signer) and `src/server/signing/gcp-kms-client.ts`
(Google calls). Tests: `tests/gcp-kms-signer.test.ts`, plus the opt-in
`tests/live/gcp-kms.test.ts` against the real service.

## Cost

- Software keys: about $0.06 per key per month, so 100 beta users is about $6 a month.
- Signing: a few cents per 10,000 signatures.
- Keys can't be deleted, only disabled or destroyed (destroyed versions stop costing).

Check [Cloud KMS pricing](https://cloud.google.com/kms/pricing) for current numbers.

## Setup (Chris does steps 1–3 in the Google Cloud console)

1. **Account and project.** Create a Google Cloud account, a project (for example
   `sauki-beta`), and a billing account. KMS needs billing even when the trial credit
   covers the cost. Enable the **Cloud Key Management Service API**.

2. **Key ring and funding key.** In Cloud Shell or with `gcloud`, choosing a location near
   where Sauki will be hosted:

   ```bash
   gcloud kms keyrings create sauki --location europe-west1
   ```

   ```bash
   gcloud kms keys create sauki-funding --keyring sauki --location europe-west1 --purpose asymmetric-signing --default-algorithm ec-sign-ed25519 --protection-level software
   ```

3. **Service account for the Sauki server**, with access to this key ring only:
   - `roles/cloudkms.signerVerifier` (sign and read public keys), and
   - a custom role with `cloudkms.cryptoKeys.create` and `cloudkms.cryptoKeys.get` (create
     one key per new wallet).

   On Render or another non-Google host, create a JSON key for the service account and
   store it base64-encoded in `GCP_CREDENTIALS_JSON_BASE64`. Treat it like a password: it
   can sign for every wallet.

4. **Settings** (Claude can do this part with the values from steps 1–3):

   ```
   SIGNER_PROVIDER=gcp-kms
   GCP_KMS_KEY_RING=projects/sauki-beta/locations/europe-west1/keyRings/sauki
   GCP_KMS_PLATFORM_KEY_VERSION=projects/sauki-beta/locations/europe-west1/keyRings/sauki/cryptoKeys/sauki-funding/cryptoKeyVersions/1
   PLATFORM_PUBLIC_KEY=<output of npm run kms:address>
   ```

   `npm run kms:address -- <key version name>` prints the funding account's Stellar
   address. Send XLM to that address to fund it. Remove `PLATFORM_FUNDING_SECRET` and
   `DEV_SIGNER_MASTER_KEY`.

5. **Check it works:**

   ```bash
   RUN_GCP_KMS_TESTS=1 npm run test:kms
   ```

   It creates one test key, signs a transaction hash and checks the signature. No money moves.

## Try it on Testnet first

The KMS signer also works on Testnet. Use it there with a Friendbot-funded funding key
before switching `STELLAR_NETWORK=public`. Existing Testnet wallets made by the dev signer
stay with the dev signer's database table, so start the KMS trial on a fresh database.
