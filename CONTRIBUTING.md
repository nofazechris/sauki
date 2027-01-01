# Working on Sauki

Start the app with `npm install` and `npm run demo` (see [How to run](README.md#how-to-run)). This page is for
developers who want to change or extend it.

## Before you push

```bash
npm run typecheck && npm run lint && npm test && npm run build
```

GitHub runs the same four on every push. `npm run test:testnet` also makes real Testnet payments; run it after changing
anything in `src/server/payments`, `src/server/signing`, `src/server/stellar` or `src/server/wallets`.

## Where to add things

| To add | Change | Test |
|---|---|---|
| **A USSD screen** | Add a state to a file in [src/server/ussd/flows/](src/server/ussd/flows/). `menu()` and `infoScreen()` in `common.ts` cover most screens | [tests/ussd-engine.test.ts](tests/ussd-engine.test.ts), which also checks the 182-character limit |
| **A USSD provider** | Add an adapter to [src/server/ussd/adapters.ts](src/server/ussd/adapters.ts). It is served at `/api/ussd/<name>`; the menus don't change | [tests/gateway-route.test.ts](tests/gateway-route.test.ts) |
| **A country** | Add it to [src/server/phone/countries.ts](src/server/phone/countries.ts). The demo phone's country code is in `src/app/simulator.tsx` | [tests/phone.test.ts](tests/phone.test.ts) |
| **A way to hold keys** | Implement `WalletSigner` from [src/server/signing/types.ts](src/server/signing/types.ts) and create it in `createSigners` in [src/server/signing/index.ts](src/server/signing/index.ts) | [tests/signing.test.ts](tests/signing.test.ts) |
| **A database column or table** | Edit [src/server/db/schema.ts](src/server/db/schema.ts), then `npm run db:generate`. Add, don't remove: live data depends on it | [tests/schema.test.ts](tests/schema.test.ts) |

## Rules that protect money

1. **Never say "successful" before Stellar confirms.** If the answer is unknown, the payment is pending, and the
   background job looks it up by its hash.
2. **Store the transaction hash before sending it**, so a crash can't hide a payment.
3. **Every payment needs a PIN proof and an idempotency key.** The same request twice must pay once.
4. **Check before signing.** A new kind of transaction needs its own purpose and its own rule in
   [src/server/signing/policy.ts](src/server/signing/policy.ts), with a test for what it must refuse.
5. **Keep keys and PINs out of everything else.** ESLint stops other folders importing the key and PIN-proof modules.
   Never log a PIN, a key or the value of a secret setting.
6. **Balances come from Stellar**, never from the database.

ESLint also fails on a forgotten `await` and on a result nobody handled, because either could lose track of a payment.
