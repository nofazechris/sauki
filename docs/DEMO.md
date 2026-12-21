# Demo video: script and shot list (about 1 minute 45 seconds)

Two kinds of clips: **you talking to the camera**, and a **screen recording of your phone** using
the locked demo phone at https://sauki-mainnet.vercel.app/phone, with real XLM.

**Record this only after the first real payment has worked.** Until then it is a draft.

## The script

| # | Time | On screen | Say |
|---|---|---|---|
| 1 | 0:00 | Your face | "Last year, Nigerians made over **669 million** transactions by dialling a code. No app. No data. Just USSD." |
| 2 | 0:10 | Your face | "But if you want digital dollars, you need a smartphone, an app and internet. About 140 million Nigerians have coverage and still don't use mobile internet." |
| 3 | 0:21 | Your face, then the landing page | "So I built Sauki. I'm Chris, and Sauki means *ease* in Hausa. It puts a Stellar wallet behind a USSD menu." |
| 4 | 0:31 | Phone: dial from the first number, create the account | "This is our demo phone, running on the real Stellar network. I dial the code, choose a PIN, and this number gets its own Stellar account." |
| 5 | 0:45 | Phone: Send money, the second number, 0.2 XLM, the confirm screen | "Now I send real money to another phone number. I see the fee, confirm, and enter my PIN." |
| 6 | 0:59 | Phone: **Payment successful** | "Sauki only says successful once Stellar has confirmed it." |
| 7 | 1:05 | Phone: the payment on the explorer | "And here it is on the blockchain. Anyone can check it." |
| 8 | 1:11 | Phone: the second number's balance | "And the other number has it. Real money, with no app to install." |
| 9 | 1:18 | Your face | "It's open source. One command runs your own copy, with free test money." |
| 10 | 1:27 | Landing page: the red closed beta card | "Sauki is in closed beta. Request an invite on the site." |
| 11 | 1:35 | Your face | "I'm Chris. This is Sauki. Dollars, with ease." |
| 12 | 1:40 | End card: logo, mascot, the site address | (music only) |

## Keep these claims accurate

- Say "**over 669 million transactions** by USSD" (2025, Central Bank of Nigeria annual report).
  Don't say "most transactions" are by USSD: it is about 1.4% of electronic payments.
- Say "**demo phone**". `*384*78#` doesn't work from a real SIM yet, so never
  show it being dialled in a phone's own call app.
- Only say "real money" over clips of real mainnet payments. The test copy uses test money.

## Record the phone screen

1. Turn on Do Not Disturb. Run `npm run phone:link` on the computer and point your phone's camera
   at the code. Enter your number and open the phone **before** you start recording, so the access
   key is never on screen. Choose PINs you use nowhere else.
2. Start the screen recording. iPhone: Control Centre, then the record button. Android: Quick
   Settings, then Screen record.
3. Follow these steps slowly, and wait two seconds on each result. Mistakes and waiting can be cut.

   | Step | Tap | Keys |
   |---|---|---|
   | First account | `*384*78#`, green button | `1`, `1`, its PIN twice |
   | Second account, after the first is ready | Change the number at the bottom, then `*384*78#`, green button | `1`, `1`, its PIN twice |
   | Send | Change back to the first number, `*384*78#`, green button | `2`, PIN, `2`, `1`, the second number, `1`, `2` for XLM, `0.2`, `1`, PIN |
   | Proof | **Dismiss**, then **View payment on Stellar**, wait, then go back | |
   | Balance | Change to the second number, `*384*78#`, green button | `2`, its PIN, `1` |

4. Record a second short clip: the landing page, scrolling slowly from the top to the red closed beta card.

## Record your voice and face

Your voice carries the whole video. Your face is only needed at the start and the end.

1. **Voice:** read the whole script in one go, in a quiet room, with the phone about a hand's width
   from your mouth (Voice Memos on iPhone, Recorder on Android). Pause two seconds between lines.
   If you slip, pause and say that line again; the mistake gets cut.
2. **Face:** record lines 1 to 3, 9 and 11 looking into the camera. Hold the phone sideways at eye
   level and face a window. Two takes each.

## How it will be edited

- Screen recordings sit in a clean frame, with your voice over them and large captions.
- Phone numbers are blurred, and PIN entry is cut.
- Waiting time is cut. The confirm screen, "Payment successful" and the explorer are held longer.
- It ends with the logo, the mascot and the site address.

## Hand over the clips

Put everything in `video/clips/` inside this project (git-ignored, so it's never uploaded). Any
file names work. Use AirDrop, a cable or Google Drive rather than WhatsApp, which lowers quality.

## If something goes wrong

- **"Your wallet is still being set up"**: wait a minute and dial again.
- **Locked after wrong PINs**: wait for the lockout to end, then dial again.
