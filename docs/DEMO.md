# Demo video: script and shot list (about 3 minutes)

Two kinds of clips: **you talking to the camera**, and a **screen recording of your phone** using
the locked demo phone at https://sauki.xyz/phone, with real XLM. The account is
created on camera, by a number that has never used Sauki.

## The script

About 450 words. Around three minutes. Say it the way you'd tell a friend; small changes are fine, but
keep the numbers exact.

| # | On screen | Say |
|---|---|---|
| 1 | Your face, with the name card | "Hey, my name is Chris, but people know me as NoFazeChris. And this is Sauki, what I built for Stellar Hacks: Full Orbit." |
| 2 | Your face beside the big numbers | "So, Nigeria is third in the world for grassroots crypto adoption. In a single year, we saw over 38 billion dollars in crypto activity. But there's a catch. To be part of it, you need a smartphone, an app, and internet. And about 140 million Nigerians live where there's mobile internet, and still don't use it." |
| 3 | Animated basic phone, "669M+", then your face | "So how do people here move money without internet? They dial a code. In 2025 alone, Nigerians made over 669 million USSD transactions, and that's up almost 21 percent in one year. No app. No data. You just dial. And that got me thinking: what if sending digital dollars was that easy?" |
| 4 | Logo and mascot, then the steps | "That's why I built Sauki. In Hausa, it means ease. Your phone number gets its own Stellar account. You dial a code, pick a number, enter your PIN, and the money moves. That's it." |
| 5 | Your face; a card with `*384*78#` flies at the camera | "I believe offline payments are the next big step for crypto. But don't just take my word for it. Let me show you." |
| 6 | Your phone recording: dial, **Create account**, set a PIN | "I'm starting with a number that has never used Sauki. I dial star 384, star 78, hash. I choose Create account, and I set a PIN. And just like that, this phone number has its own Stellar account." |
| 7 | Your phone recording: log in with the other number, **Send money**, the confirm screen | "Now let's send it some money. From my other number, I dial the same code, log in, and choose Send money. I just type the phone number. No long wallet address. Today I'm sending XLM, but digital dollars work the same way. I check the details, and enter my PIN." |
| 8 | Your phone recording: **Payment successful**, the payment on Stellar, then the balance on the new number | "Payment successful. Sauki only says that after Stellar confirms it. And here it is on the blockchain. Real money, and anyone can check it. Now, back to the new number. And there it is. The money is in." |
| 9 | Animated diagram: phone, Sauki, Stellar | "So what's happening behind the scenes? Your reply goes to Sauki's server. Sauki checks your PIN, then signs the payment with your own account's key, which stays encrypted. Stellar moves the money and confirms it in seconds, for a tiny fee. And if the other person isn't on Sauki yet, it tells you before any money moves." |
| 10 | Your face, with "Today" and "Next" | "Now, let me be honest with you. What you just saw is our demo phone, on the real Stellar network. The next step is getting our code onto the mobile networks, so you can dial it from any SIM in Nigeria." |
| 11 | The three commands, then the invite card | "Sauki is open source, so you can run it yourself today, with free test money. Or go to sauki dot xyz, and message me on X for an invite to the beta." |
| 12 | Your face, then the end card with the mascot | "I'm NoFazeChris, and this is Sauki. Dollars, with ease." |

## Keep these claims accurate

- Say "**over 669 million transactions** by USSD" (2025, Central Bank of Nigeria annual report).
  Don't say "most transactions" are by USSD: it is about 1.4% of electronic payments.
- Keep the "Sauki demo phone" label in the picture during the demo, and keep line 10. `*384*78#`
  doesn't work from a real SIM yet, so never show it being dialled in a phone's own call app.
- Say "**38 billion dollars** in crypto activity" (July 2025 to June 2026) and "**third** for grassroots
  adoption" (Chainalysis 2026). Older reports give other totals; don't mix them.
- Don't say an account is made for somebody who gets money without one. On mainnet Sauki refuses that
  payment. On Testnet the money waits on Stellar, and the account is opened when its owner joins.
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

## Record yourself

One video of you saying the whole script gives both your face and your voice.

1. Hold the phone sideways at eye level, or prop it up. Face a window, in a quiet room with a plain
   background. Stay about an arm's length away, so the voice is clear.
2. Look into the camera and say lines 1 to 12 in order. Pause two seconds between lines.
3. If you slip, pause and say that whole line again. Mistakes get cut.

## How it is edited

The graphics, diagram, mascot, captions, music and effects are already made, and follow the words.
Your clips replace the stand-ins. Phone numbers are blurred, and PIN entry and waiting are cut.

## Hand over the clips

Put everything in `video/clips/` inside this project (git-ignored, so it's never uploaded). Any
file names work. Use AirDrop, a cable or Google Drive rather than WhatsApp, which lowers quality.

## If something goes wrong

- **"Your wallet is still being set up"**: wait a minute and dial again.
- **Locked after wrong PINs**: wait for the lockout to end, then dial again.
