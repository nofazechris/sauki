# Demo video: script and shot list (about 1 minute 45 seconds)

Two kinds of clips: **you talking to the camera**, and a **screen recording of your phone** using
the live Testnet demo at https://sauki-six.vercel.app/demo.

## The script

| # | Time | On screen | Say |
|---|---|---|---|
| 1 | 0:00 | Your face | "Last year, Nigerians made over **669 million** transactions by dialling a code. No app. No data. Just USSD." |
| 2 | 0:10 | Your face | "But if you want digital dollars, you need a smartphone, an app and internet. About 140 million Nigerians have coverage and still don't use mobile internet." |
| 3 | 0:21 | Your face, then the landing page | "So I built Sauki. I'm Chris, and Sauki means *ease* in Hausa. It puts a Stellar wallet behind a USSD menu." |
| 4 | 0:31 | Phone: dial as Amina, create the account | "This is our demo phone, running on Stellar's test network. I dial the code, choose a PIN, and Amina gets her own Stellar account." |
| 5 | 0:45 | Phone: Send money, Tunde's number, 10 USDC, the confirm screen | "Now she sends ten dollars to Tunde, using just his phone number. She sees the fee, confirms, and enters her PIN." |
| 6 | 0:59 | Phone: **Payment successful** | "Sauki only says successful once Stellar has confirmed it." |
| 7 | 1:05 | Phone: the payment on the explorer | "And here it is on the blockchain. Anyone can check it." |
| 8 | 1:11 | Phone: Tunde's balance, 10 USDC | "Tunde has his ten dollars. No app, no data." |
| 9 | 1:18 | Your face | "You can try it right now on Testnet. It's free, with test money, and you don't need a wallet or a Nigerian SIM." |
| 10 | 1:27 | Landing page: Testnet and Mainnet cards | "Next is our mainnet closed beta, by invitation. Request an invite on the site." |
| 11 | 1:35 | Your face | "I'm Chris. This is Sauki. Dollars, with ease." |
| 12 | 1:40 | End card: logo, mascot, sauki-six.vercel.app | (music only) |

## Keep these claims accurate

- Say "**over 669 million transactions** by USSD" (2025, Central Bank of Nigeria annual report).
  Don't say "most transactions" are by USSD: it is about 1.4% of electronic payments.
- Say "**demo phone**" and "**Testnet**". `*384*78#` doesn't work from a real SIM yet, so never
  show it being dialled in a phone's own call app.
- Say the mainnet beta is "**next**". It isn't open yet.

## Record the phone screen

1. Turn on Do Not Disturb. Open https://sauki-six.vercel.app/demo in a private tab, so you get two
   new numbers.
2. Start the screen recording. iPhone: Control Centre, then the record button. Android: Quick
   Settings, then Screen record.
3. Follow these steps slowly, and wait two seconds on each result. Mistakes and waiting can be cut.

   | Step | Tap | Keys |
   |---|---|---|
   | Amina's account | **Amina**, green key | `1`, `1`, `2580`, `2580` |
   | Tunde's account, after Amina's is ready | **Tunde**, green key | `1`, `1`, `7391`, `7391` |
   | Test money (about 15 seconds) | **Amina**, then **Get test funds** | |
   | Send | **Amina**, green key | `2`, `2580`, `2`, `1`, Tunde's number, `1`, `1`, `10`, `1`, `2580` |
   | Proof | **View on explorer**, wait, then go back | |
   | Tunde's balance | **Tunde**, green key | `2`, `7391`, `1` |

4. Record a second short clip: the landing page, scrolling slowly from the top to the two cards.

## Record your voice and face

Your voice carries the whole video. Your face is only needed at the start and the end.

1. **Voice:** read the whole script in one go, in a quiet room, with the phone about a hand's width
   from your mouth (Voice Memos on iPhone, Recorder on Android). Pause two seconds between lines.
   If you slip, pause and say that line again; the mistake gets cut.
2. **Face:** record lines 1 to 3, 9 and 11 looking into the camera. Hold the phone sideways at eye
   level and face a window. Two takes each.

## How it will be edited

- Screen recordings sit in a clean frame, with your voice over them and large captions.
- A small "Stellar Testnet, test money" label stays on every demo shot.
- Waiting time is cut. The confirm screen, "Payment successful" and the explorer are held longer.
- It ends with the logo, the mascot and sauki-six.vercel.app.

## Hand over the clips

Put everything in `video/clips/` inside this project (git-ignored, so it's never uploaded). Any
file names work. Use AirDrop, a cable or Google Drive rather than WhatsApp, which lowers quality.

## If something goes wrong

- **"Testnet is busy"** on Get test funds: wait 10 seconds and press again. If no test USDC is
  available the button sends XLM only; send XLM instead (`2` at "Choose what to send").
- **"Your wallet is still being set up"**: wait a minute and dial again.
- **Locked after wrong PINs**: press **Give me new numbers** and start again.
