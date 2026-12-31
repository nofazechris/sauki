import type { PinPolicyError } from "@/server/auth/pin-policy";
import type { WaitingSummary } from "@/server/payments/waiting-payments";
import { formatAmount, lines } from "@/server/ussd/text";
import { attemptsNotice, end, goto, lockedMessage, menu, MSG } from "@/server/ussd/flows/common";
import type { FlowContext, StateHandler } from "@/server/ussd/types";

/**
 * Welcome, registration and login (PRD §6). The phone number always comes from the
 * session (the network), never from typed input.
 */
const HELP = "Sauki: send and receive digital dollars (USDC) and XLM from any phone. ";
const HELP_TESTNET = "This is a Testnet demo: balances are test tokens with no value.";
const HELP_MAINNET = "This is a closed beta with real money: send small amounts only.";

export const NOT_INVITED = "Sauki is in closed beta. This number is not on the invite list yet.";

export const REGISTERED_OK = "Your account has been created successfully. Your Stellar wallet is ready.";
const REGISTERED_PENDING =
  "Your account has been created. Your Stellar wallet is being set up. Dial again in a minute to log in.";

export function pinRule(policy: { minLength: number; maxLength: number }): string {
  return policy.minLength === policy.maxLength
    ? `${policy.minLength} digit`
    : `${policy.minLength}-${policy.maxLength} digit`;
}

export function pinProblem(error: PinPolicyError, policy: { minLength: number; maxLength: number }): string {
  return error === "pin_too_weak" ? "That PIN is too easy to guess." : `PIN must be ${pinRule(policy)}s.`;
}

async function waitingFor(ctx: FlowContext): Promise<WaitingSummary | null> {
  return (await ctx.deps.waiting?.summaryFor(ctx.phone.e164)) ?? null;
}

export function moneyText(w: WaitingSummary): string {
  return w.only ? `${formatAmount(w.only.amount)} ${w.only.assetCode}` : `${w.count} payments`;
}

export const onboardingStates: Record<string, StateHandler> = {
  START: menu("none", async (ctx) => {
    const w = await waitingFor(ctx);
    return lines("Welcome to Sauki", w && `${moneyText(w)} waiting for you!`);
  }, [
    {
      label: "Create account",
      select: async (ctx) =>
        (await ctx.deps.users.findByPhone(ctx.phone.e164))
          ? end("This number already has an account. Dial again and choose 2 to log in.")
          : ctx.deps.access && !ctx.deps.access.canRegister(ctx.phone.e164)
            ? end(NOT_INVITED)
            : goto("REG_CONFIRM"),
    },
    {
      label: "Login",
      select: async (ctx) => ((await ctx.deps.users.findByPhone(ctx.phone.e164)) ? goto("LOGIN_PIN") : end(MSG.notRegistered)),
    },
    { label: "Help", select: (ctx) => end(HELP + (ctx.deps.network === "testnet" ? HELP_TESTNET : HELP_MAINNET)) },
  ]),

  REG_CONFIRM: menu("none", (ctx) => `Create an account for\n${ctx.phone.e164}?`, [
    { label: "Yes", select: () => goto("REG_PIN") },
    { label: "No", select: () => end("Registration cancelled.") },
  ]),

  REG_PIN: {
    auth: "none",
    prompt: (ctx) => `Create a ${pinRule(ctx.deps.pinPolicy)} PIN.\nNever share your PIN with anyone.`,
    onInput: async (ctx, input) => {
      const created = await ctx.deps.pins.createPinHash(input);
      if (!created.ok) return goto("REG_PIN", { notice: pinProblem(created.error, ctx.deps.pinPolicy) });
      // Only the Argon2id hash is kept between screens, never the PIN itself.
      return goto("REG_PIN_CONFIRM", { data: { pendingPinHash: created.pinHash } });
    },
  },

  REG_PIN_CONFIRM: {
    auth: "none",
    prompt: () => "Re-enter your PIN:",
    onInput: async (ctx, input) => {
      const pinHash = ctx.data.pendingPinHash;
      if (typeof pinHash !== "string") return goto("REG_PIN", { clear: true });
      if (!(await ctx.deps.pins.confirmsHash(pinHash, input))) {
        return goto("REG_PIN", { clear: true, notice: "PINs did not match. Try again." });
      }
      const waiting = await waitingFor(ctx);
      const result = await ctx.deps.registration.register({ phoneNumber: ctx.phone.e164, pinHash });
      if (!result.ok) {
        if (result.error === "already_registered") return end("This number already has an account. Dial again and choose 2 to log in.");
        if (result.error === "not_invited") return end(NOT_INVITED);
        return end("Sorry, we could not create your account. Please try again later.");
      }
      if (result.wallet.status !== "active") return end(REGISTERED_PENDING);
      return end(waiting ? `${REGISTERED_OK} ${moneyText(waiting)} on the way: dial again in a few seconds.` : REGISTERED_OK);
    },
  },

  LOGIN_PIN: {
    auth: "none",
    prompt: () => "Enter your PIN:",
    onInput: async (ctx, input) => {
      const r = await ctx.deps.auth.login(ctx.session, input);
      if (r.ok) {
        const user = await ctx.deps.users.findById(r.userId);
        if (user?.accountStatus === "pending_wallet") {
          // Finish an interrupted wallet setup in the background; menus report "being set up".
          void ctx.deps.registration.ensureWallet(r.userId).catch(() => undefined);
        }
        return goto("MAIN", { clear: true });
      }
      switch (r.reason) {
        case "incorrect_pin":
          return goto("LOGIN_PIN", { notice: attemptsNotice(r.attemptsRemaining) });
        case "locked":
          return end(lockedMessage(r.lockedUntil));
        case "not_registered":
          return end(MSG.notRegistered);
        case "session_expired":
          return end("Your session has expired. Please dial again.");
        case "account_unavailable":
          return end(MSG.accountUnavailable);
      }
    },
  },
};

