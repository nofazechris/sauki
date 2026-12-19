# Demo video script (about 3 minutes)

Everything in the demo is real Stellar **Testnet** activity: real accounts, real
transactions, verifiable on a block explorer. Test tokens have no value.

## Before recording (5 minutes)

```bash
# Stop the app first (Ctrl+C in its terminal), then:
npm run demo:reset   # wipe the local demo database (refuses to touch Neon)
npm run dev          # start again
```

1. Open http://localhost:3000 in a browser window about 1440×900, zoom 100%. The demo phone is at /demo.
2. Rehearse once: register Amina and Tunde, then press **Get test funds** for Amina. That
   button's first use takes about 15 seconds while it sets up its Testnet account; afterwards
   it's quick. Then run `npm run demo:reset` and restart so the recording starts clean.
   (Or keep the rehearsal data and skip straight to the send.)
3. Demo numbers and PINs (test only):

   | Person | Number | PIN |
   |---|---|---|
   | Amina (sender) | shown on the page | 2580 |
   | Tunde (receiver) | shown on the page | 7391 |

   PINs can't be repeated digits or straight runs (1111, 1234), so pick ones like these.

## Shots

**1. Hook: landing page hero (0:00–0:20)**
Say: "Over 200 million mobile lines in Nigeria, but around 140 million people under mobile
broadband coverage still don't use mobile internet. They already bank with USSD codes. We
put digital dollars, USDC on Stellar, behind one short code."
Slowly scroll through the four figures and the four-step walkthrough.

**2. Register (0:20–0:50)**
Click **Try the demo** (opens /demo). Click **Tunde**, press the green key, choose `1`, `1`,
enter PIN `7391` twice. Replies can be typed and sent with Enter, or with the phone's Send key.
Say: "Dial, create a PIN, and a real Stellar account is opened for this phone number in
seconds." Point at the session log: PINs are masked.
(If Amina isn't registered yet, do the same for her first. Keep the cut tight.)

**3. Fund (0:50–1:10)**
Click **Amina**, then **Get test funds**.
Say: "This plays an outside wallet sending Amina test XLM and Circle's test USDC. It's an
ordinary deposit on Stellar, and the app picks it up automatically."

**4. Send by phone number (1:10–2:00)**
Dial as Amina: `2` (Login) → `2580` → `1` (Check balance, show USDC) → `0` → `2` (Send money)
→ `1` (Phone number) → Tunde's number → `1` (Yes, the registered user) → `1` (USDC) → `10` →
`1` (Confirm) → `2580`.
Say on the confirm screen: "Every payment shows the network fee and needs the PIN."
On **Payment successful**: "Successful only after the Stellar network confirmed it." Click the
red **Payment confirmed on Stellar · View on explorer ↗** bar and show the payment on
stellar.expert, then come back.

**5. Receiver (2:00–2:30)**
Press **OK**, click **Tunde**, dial: `2` → `7391` → `1` (balance shows **USDC: 10.00**) → `0` → `4` (history
shows **+10.00 USDC OK**).
Say: "Tunde never needed an app, a smartphone or data."

**6. Close (2:30–3:00)**
Go back to the landing page and scroll to the security section. Say: "Each user has their own Stellar account. PINs are hashed and
lock after repeated wrong tries. Keys never leave the server. Next step: a live short code with
a Nigerian USSD aggregator."

## If something goes wrong

- **"Testnet is busy"** on Get test funds: wait 10 seconds and press again. If Testnet has
  no USDC liquidity, the button sends XLM only; send XLM in the demo instead (choose `2` at
  "Choose what to send").
- **"Your wallet is still being set up"**: Testnet was slow; dial again after a few seconds.
- **Locked account** after wrong PINs: run `npm run demo:reset` (or wait 30 minutes).
- Check service health at http://localhost:3000/api/health.
