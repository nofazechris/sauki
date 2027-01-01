import { randomUUID } from "node:crypto";
import { StrKey } from "@stellar/stellar-sdk";
import { toStroops } from "@/server/balances/balance-service";
import type { PaymentFailure, PaymentOutcome, PaymentRecipient } from "@/server/payments/port";
import { HOLD_DAYS, MAX_WAITING_PER_SENDER } from "@/server/payments/waiting-payments";
import { maskPhoneNumber, normalizePhoneNumber } from "@/server/phone/normalize";
import type { SupportedAssetCode } from "@/server/stellar/network";
import { activeWallet, attemptsNotice, end, goto, lockedMessage, menu, MSG } from "@/server/ussd/flows/common";
import { formatAmount, lines, shortAddress } from "@/server/ussd/text";
import type { FlowContext, StateHandler, Step } from "@/server/ussd/types";

/**
 * Send money (PRD §10): recipient → asset → amount → summary → PIN → payment.
 * The summary is always shown before the PIN (PRD §13.2). Each summary gets its own
 * idempotency key, so a resent request can never pay twice. A sender who dials again after a
 * dropped session starts a new payment, so SEND_WARNING asks first when that could pay twice.
 */
export const NOT_REGISTERED =
  "This phone number is not registered. The recipient must create an account before you can send money.";
const AMOUNT_RE = /^\d{1,12}(\.\d{1,7})?$/;
/** The funding account pays it: see stellar/sponsored-fee.ts. */
const FEE_TEXT = "free, paid by Sauki";

const FAILURE_TEXT: Record<PaymentFailure, string> = {
  insufficient_balance: "Payment failed: insufficient balance. No money was moved.",
  insufficient_xlm_reserve: "Payment failed: not enough XLM left for the network reserve. No money was moved.",
  recipient_no_trustline: "Payment failed: the recipient's wallet cannot receive USDC yet. No money was moved.",
  recipient_not_found: "Payment failed: the recipient's Stellar account does not exist. No money was moved.",
  sender_wallet_not_ready: MSG.walletPending,
  network_unavailable: "The Stellar network is unavailable. No money was moved. Please try again later.",
  expired: "Payment was not confirmed in time and has been cancelled. No money was moved.",
  limit_exceeded: "Payment failed: above the beta limit for your account. No money was moved.",
  memo_required: "Payment failed: this address needs a memo, which Sauki cannot send yet. No money was moved.",
  recipient_just_joined: "They have just joined Sauki. No money was moved. Please send again.",
  too_many_waiting: `You already have ${MAX_WAITING_PER_SENDER} payments waiting for people to join. No money was moved.`,
  rejected: "Payment failed. No money was moved.",
};

function recipientLabel(ctx: FlowContext): string {
  return ctx.data.rcptKind === "address"
    ? shortAddress(String(ctx.data.rcptAddress))
    : maskPhoneNumber(String(ctx.data.rcptPhone));
}

async function requireWallet(ctx: FlowContext, next: Step): Promise<Step> {
  return (await activeWallet(ctx)) ? next : goto("MAIN", { clear: true, notice: MSG.walletPending });
}

function recipientOf(ctx: FlowContext): PaymentRecipient {
  const d = ctx.data;
  if (d.rcptKind === "phone") return { kind: "phone", userId: String(d.rcptUserId) };
  if (d.rcptKind === "new_number") return { kind: "new_number", phone: String(d.rcptPhone) };
  return { kind: "address", address: String(d.rcptAddress) };
}

async function availableOf(ctx: FlowContext, asset: SupportedAssetCode): Promise<string | null> {
  const wallet = await activeWallet(ctx);
  if (!wallet) return null;
  try {
    const b = await ctx.deps.balances.getBalances(wallet.stellarPublicKey);
    if (!b) return null;
    return asset === "XLM" ? b.xlm.available : (b.usdc?.available ?? "0");
  } catch {
    return null; // unknown: the payment service re-checks server-side before signing
  }
}

export function outcomeText(outcome: PaymentOutcome, summary: string, waiting = false): string {
  switch (outcome.status) {
    case "successful":
      if (waiting) {
        return lines("Sent. The money is waiting.", summary, `Ask them to join within ${HOLD_DAYS} days.`, `Ref: ${outcome.transactionHash}`);
      }
      return lines("Payment successful.", summary, `Ref: ${outcome.transactionHash}`);
    case "pending":
      return lines(
        "Payment submitted and awaiting network confirmation. Check Transaction history shortly.",
        `Ref: ${outcome.transactionHash}`,
      );
    case "duplicate":
      return lines("This payment was already submitted.", outcome.transactionHash && `Ref: ${outcome.transactionHash}`);
    case "failed":
      return FAILURE_TEXT[outcome.reason];
    case "unavailable":
      return "Sending is not enabled in this build yet. No money was moved.";
  }
}

export const sendStates: Record<string, StateHandler> = {
  SEND_MENU: menu(
    "required",
    "Send money",
    [
      { label: "To phone number", select: (ctx) => requireWallet(ctx, goto("SEND_PHONE")) },
      { label: "To Stellar wallet address", select: (ctx) => requireWallet(ctx, goto("SEND_ADDRESS")) },
    ],
    { "0": () => goto("MAIN", { clear: true }) },
  ),

  SEND_PHONE: {
    auth: "required",
    prompt: () => lines("Enter the recipient's phone number:", "0. Back"),
    onInput: async (ctx, input) => {
      if (input === "0") return goto("SEND_MENU", { clear: true });
      // Local numbers default to the sender's own country.
      const phone = normalizePhoneNumber(input, ctx.phone.country);
      if (!phone.ok) {
        return goto("SEND_PHONE", {
          notice: phone.error === "unsupported_country" ? "Numbers from that country are not supported." : "Invalid phone number.",
        });
      }
      if (phone.e164 === ctx.phone.e164) return goto("SEND_PHONE", { notice: "You cannot send money to yourself." });
      const recipient = await ctx.deps.users.findByPhone(phone.e164);
      if (!recipient) {
        if (!ctx.deps.waiting) return end(NOT_REGISTERED);
        return goto("SEND_NEW_CONFIRM", { data: { rcptKind: "new_number", rcptPhone: phone.e164 } });
      }
      const wallet = await ctx.deps.users.findWallet(recipient.id);
      if (!wallet || wallet.provisioningStatus !== "active") {
        return end("The recipient's wallet is still being set up. Please try again later.");
      }
      return goto("SEND_PHONE_CONFIRM", { data: { rcptKind: "phone", rcptUserId: recipient.id, rcptPhone: phone.e164 } });
    },
  },

  SEND_PHONE_CONFIRM: menu("required", (ctx) => lines("Send to registered user", `${maskPhoneNumber(String(ctx.data.rcptPhone))}?`), [
    { label: "Yes", select: () => goto("SEND_ASSET") },
    { label: "No", select: () => goto("SEND_PHONE", { clear: true }) },
  ]),

  SEND_NEW_CONFIRM: menu(
    "required",
    (ctx) =>
      lines(
        `${maskPhoneNumber(String(ctx.data.rcptPhone))} is not on Sauki yet.`,
        `Your money waits ${HOLD_DAYS} days for them to join, then comes back to you.`,
      ),
    [
      { label: "Continue", select: () => goto("SEND_ASSET") },
      { label: "Cancel", select: () => goto("SEND_PHONE", { clear: true }) },
    ],
  ),

  SEND_ADDRESS: {
    auth: "required",
    prompt: () => lines("Enter the recipient's Stellar address (starts with G).", "Not for exchanges: they need a memo.", "0. Back"),
    onInput: async (ctx, input) => {
      if (input === "0") return goto("SEND_MENU", { clear: true });
      const address = input.replace(/\s+/g, "").toUpperCase();
      if (address.startsWith("M") && StrKey.isValidMed25519PublicKey(address)) {
        return goto("SEND_ADDRESS", { notice: "Only addresses starting with G are supported." });
      }
      if (!StrKey.isValidEd25519PublicKey(address)) return goto("SEND_ADDRESS", { notice: "Invalid Stellar address." });
      const own = await activeWallet(ctx);
      if (own?.stellarPublicKey === address) return goto("SEND_ADDRESS", { notice: "That is your own address." });
      return goto("SEND_ASSET", { data: { rcptKind: "address", rcptAddress: address } });
    },
  },

  SEND_ASSET: menu(
    "required",
    "Choose what to send:",
    [
      { label: "USDC", select: () => goto("SEND_AMOUNT", { data: { asset: "USDC" } }) },
      { label: "XLM", select: () => goto("SEND_AMOUNT", { data: { asset: "XLM" } }) },
    ],
    { "0": () => goto("SEND_MENU", { clear: true }) },
  ),

  SEND_AMOUNT: {
    auth: "required",
    prompt: async (ctx) => {
      const asset = ctx.data.asset as SupportedAssetCode;
      const available = await availableOf(ctx, asset);
      return lines(
        `Enter amount of ${asset} to send:`,
        available !== null && `Available: ${formatAmount(available)} ${asset}`,
        "0. Back",
      );
    },
    onInput: async (ctx, input) => {
      if (input === "0") return goto("SEND_ASSET");
      const asset = ctx.data.asset as SupportedAssetCode;
      if (!AMOUNT_RE.test(input) || toStroops(input) <= 0n) {
        return goto("SEND_AMOUNT", { notice: "Enter a valid amount, e.g. 10 or 2.5" });
      }
      const available = await availableOf(ctx, asset);
      if (available !== null && toStroops(input) > toStroops(available)) {
        return goto("SEND_AMOUNT", { notice: "Insufficient balance." });
      }
      const data = { amount: input, idemKey: randomUUID() };
      const now = ctx.deps.clock?.() ?? new Date();
      const risk = await ctx.deps.history.resendRisk(ctx.userId!, { recipient: recipientOf(ctx), asset, amount: input }, now);
      if (!risk) return goto("SEND_SUMMARY", { data });
      const minutesAgo = risk.kind === "repeat" ? Math.max(0, Math.floor((now.getTime() - risk.sentAt.getTime()) / 60_000)) : null;
      return goto("SEND_WARNING", { data: { ...data, sentMinutesAgo: minutesAgo } });
    },
  },

  SEND_WARNING: menu(
    "required",
    (ctx) => {
      const min = ctx.data.sentMinutesAgo;
      if (typeof min !== "number") return lines("Your last payment is not confirmed yet.", "Sending now could pay twice.");
      return lines(
        `You already sent ${formatAmount(String(ctx.data.amount))} ${String(ctx.data.asset)} to ${recipientLabel(ctx)}`,
        `${min < 1 ? "just now" : `${min} min ago`}. Send it again?`,
      );
    },
    [
      { label: "Check history", select: () => goto("HISTORY", { clear: true }) },
      { label: "Send anyway", select: () => goto("SEND_SUMMARY") },
      { label: "Cancel", select: () => goto("MAIN", { clear: true, notice: "Payment cancelled." }) },
    ],
  ),

  SEND_SUMMARY: menu(
    "required",
    (ctx) =>
      lines(
        "Confirm payment",
        `Send ${formatAmount(String(ctx.data.amount))} ${String(ctx.data.asset)}`,
        `To ${recipientLabel(ctx)}`,
        `Network fee: ${FEE_TEXT}`,
      ),
    [
      { label: "Confirm", select: () => goto("SEND_PIN") },
      { label: "Cancel", select: () => goto("MAIN", { clear: true, notice: "Payment cancelled." }) },
    ],
  ),

  SEND_PIN: {
    auth: "required",
    prompt: () => "Enter your PIN to confirm:",
    onInput: async (ctx, input) => {
      const pin = await ctx.deps.auth.verifyTransactionPin(ctx.session, input);
      if (!pin.ok) {
        switch (pin.reason) {
          case "incorrect_pin":
            return goto("SEND_PIN", { notice: attemptsNotice(pin.attemptsRemaining) });
          case "locked":
            return end(lockedMessage(pin.lockedUntil));
          case "not_registered":
          case "session_expired":
          case "account_unavailable":
            return end("Your session has expired. Please dial again. No money was moved.");
        }
      }
      const d = ctx.data;
      const outcome = await ctx.deps.payments.send({
        senderUserId: ctx.userId!,
        recipient: recipientOf(ctx),
        asset: d.asset as SupportedAssetCode,
        amount: String(d.amount),
        idempotencyKey: String(d.idemKey),
        pinVerification: pin.proof,
      });
      const summary = `${formatAmount(String(d.amount))} ${String(d.asset)} to ${recipientLabel(ctx)}`;
      return end(outcomeText(outcome, summary, d.rcptKind === "new_number"));
    },
  },
};
