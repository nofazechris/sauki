# Demo video: script and shot list (about 3 minutes)

Two kinds of clips: **you talking to the camera**, and a **screen recording of your phone** using
the locked demo phone at https://sauki-mainnet.vercel.app/phone, with real XLM. The account is
created on camera, by a number that has never used Sauki.

## The script

About 395 words: 2:40 of talking, plus room for the demo to breathe.

| # | Time | On screen | Say |
|---|---|---|---|
| 1 | 0:00 | Your face | "Hey, my name is Chris. People know me as No Faze Chris, and I built Sauki for Stellar Hacks: Full Orbit." |
| 2 | 0:08 | Your face, with the numbers as large captions | "Nigeria ranks **third in the world** for grassroots crypto adoption. In just one year, we recorded over **38 billion dollars** in crypto activity. But to be part of that, you need a smartphone, an app, and internet. And about **140 million** Nigerians live where there is mobile internet, and still don't use it." |
| 3 | 0:30 | Your face | "So what do we do? We dial a code. In 2025 alone, Nigerians made over **669 million** USSD transactions. That's up almost 21 percent. No app. No data. So I asked myself: why can't sending digital dollars be that easy?" |
| 4 | 0:47 | Landing page, then your face | "That's why I built Sauki. In Hausa, it means *ease*. Sauki gives your phone number its own Stellar account. You dial a code, pick a number, enter your PIN, and the money moves. It's made for people with no app and no internet." |
| 5 | 1:05 | Hold up a paper with `*384*78#` written on it, then push it towards the camera | "I believe offline payments are the next big step for crypto. So let me show you." |
| 6 | 1:11 | Phone: dial, **Create account**, set a PIN | "I dial star 384 star 78 hash. This number has never used Sauki, so I choose Create account, and I set my PIN. And that's it. This phone number now has its own Stellar account." |
| 7 | 1:31 | Phone: dial again, log in, **Send money**, the confirm screen | "Now I dial again, log in, and choose Send money. I type a phone number, not a long wallet address. I pick XLM, but digital dollars work the same way. I check the details, and confirm with my PIN." |
| 8 | 1:52 | Phone: **Payment successful**, then the payment on Stellar | "Payment successful. Sauki only says that after Stellar confirms it. And here it is on the blockchain. Real money, and anyone can check it." |
| 9 | 2:06 | Simple diagram: phone → Sauki → Stellar | "So how does it work? Your reply goes to Sauki's server. It checks your PIN, signs with your own account's encrypted key, and sends the payment to Stellar. Stellar settles it in seconds, for a tiny fee. And if the person isn't on Sauki yet, it tells you before any money moves." |
| 10 | 2:28 | Your face | "What you just saw is our demo phone, running on the real Stellar network. The next step is getting the code onto the mobile networks, so it works from any SIM in Nigeria." |
| 11 | 2:42 | Your face, then the GitHub page and the closed beta card | "Sauki is open source, so you can run it yourself today with free test money. Or go to the website and request an invite to the mainnet beta." |
| 12 | 2:53 | Your face, then the end card | "I'm No Faze Chris, and this is Sauki. Dollars, with ease." |

## Keep these claims accurate

- Say "**over 669 million transactions** by USSD" (2025, Central Bank of Nigeria annual report).
  Don't say "most transactions" are by USSD: it is about 1.4% of electronic payments.
- Keep the "Sauki demo phone" label in the picture during the demo, and keep line 10. `*384*78#`
  doesn't work from a real SIM yet, so never show it being dialled in a phone's own call app.
- Say "**38 billion dollars** in crypto activity" (July 2025 to June 2026) and "**third** for grassroots
  adoption" (Chainalysis 2026). Older reports give other totals; don't mix them.
- Don't say an account is made for somebody who gets money without one. Sauki refuses that payment.
- Only say "real money" over clips of real mainnet payments. The test copy uses test money.

## Record the phone screen

1. Turn on Do Not Disturb. Run `npm run phone:link` on the computer and point your phone's camera
   at the code. Enter your number and open the phone **before** you start recording, so the access
   key is never on screen. Choose PINs you use nowhere else.
2. Start the screen recording. iPhone: Control Centre, then the record button. Android: Quick
   Settings, then Screen record.
3. Follow these steps slowly, and wait two seconds on each result. Mistakes and waiting can be cut.
   Use an invited number that has **no account yet**. The person receiving needs an account already.

   | Step | Tap | Keys |
   |---|---|---|
   | New account | `*384*78#`, green button | `1`, `1`, a PIN twice |
   | Send | `*384*78#`, green button | `2`, PIN, `2`, `1`, the other number, `1`, `2` for XLM, `0.2`, `1`, PIN |
   | Proof | **Dismiss**, then **View payment on Stellar**, wait, then go back | |

   A number can only be new once. For another take of the first step, invite another number. Sauki
   puts 2 XLM in each new account.

4. Record a second short clip: the landing page, scrolling slowly from the top to the red closed beta card.

## Record your voice and face

Your voice carries the whole video. Your face is needed before and after the demo.

1. **Voice:** read the whole script in one go, in a quiet room, with the phone about a hand's width
   from your mouth (Voice Memos on iPhone, Recorder on Android). Pause two seconds between lines.
   If you slip, pause and say that line again; the mistake gets cut.
2. **Face:** record lines 1 to 5 and 10 to 12 looking into the camera. Hold the phone sideways at eye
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
