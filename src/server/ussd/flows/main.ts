import { SUPPORTED_COUNTRIES } from "@/server/phone/countries";
import { maskPhoneNumber } from "@/server/phone/normalize";
import type { HistoryItem } from "@/server/history/history-service";
import { activeWallet, attemptsNotice, end, goto, infoScreen, lockedMessage, menu, MSG } from "@/server/ussd/flows/common";
import { moneyText, pinProblem, pinRule } from "@/server/ussd/flows/onboarding";
import { formatAmount, formatTime, lines, shortAddress } from "@/server/ussd/text";
import type { FlowContext, StateHandler } from "@/server/ussd/types";

const HISTORY_PAGE = 4;

/** Picks up deposits that arrived since the last background poll; never blocks the screen for long. */
async function syncDeposits(ctx: FlowContext): Promise<void> {
  if (!ctx.deps.deposits || !ctx.userId) return;
  const timeout = new Promise((resolve) => setTimeout(resolve, 3000));
  await Promise.race([ctx.deps.deposits.syncUser(ctx.userId).catch(() => undefined), timeout]);
}

/**
 * Brings in money that was sent before this user joined, and says so if some is still landing.
 * Usually there is none, and it costs two queries.
 */
async function collectWaiting(ctx: FlowContext): Promise<string | null> {
  if (!ctx.deps.waiting || !ctx.userId) return null;
  const timeout = new Promise((resolve) => setTimeout(resolve, 6000));
  await Promise.race([ctx.deps.waiting.claimFor(ctx.userId).catch(() => undefined), timeout]);
  const left = await ctx.deps.waiting.summaryFor(ctx.phone.e164);
  return left && `${moneyText(left)} on the way: check again soon.`;
}

async function addressText(ctx: FlowContext): Promise<string> {
  const wallet = await activeWallet(ctx);
  if (!wallet) return MSG.walletPending;
  return lines("Your Stellar address:", wallet.stellarPublicKey, "Share it to receive USDC or XLM from any Stellar wallet.");
}

async function balanceText(ctx: FlowContext): Promise<string> {
  const wallet = await activeWallet(ctx);
  if (!wallet) return MSG.walletPending;
  const onTheWay = await collectWaiting(ctx);
  let b;
  try {
    b = await ctx.deps.balances.getBalances(wallet.stellarPublicKey);
  } catch {
    return "Balances are unavailable right now. Please try again shortly.";
  }
  if (!b) return MSG.walletPending;
  return lines(
    ctx.deps.network === "testnet" ? "Balance (Testnet test tokens)" : "Balance",
    `USDC: ${b.usdc ? formatAmount(b.usdc.available) : "not enabled"}`,
    `XLM: ${formatAmount(b.xlm.available)}`,
    `(${formatAmount(b.xlm.reserved)} XLM held as network reserve)`,
    onTheWay,
  );
}

function counterpartyText(item: HistoryItem): string {
  if (!item.counterparty) return "";
  return item.counterparty.kind === "phone" ? maskPhoneNumber(item.counterparty.value) : shortAddress(item.counterparty.value);
}

const STATUS_SHORT = { successful: "OK", pending: "Pending", failed: "Failed", waiting: "Waiting", returned: "Returned" } as const;
const STATUS_LONG = {
  successful: "Successful",
  pending: "Pending",
  failed: "Failed",
  waiting: "Waiting for them to join",
  returned: "Returned to you",
} as const;

export const mainStates: Record<string, StateHandler> = {
  MAIN: menu("required", "Welcome back", [
    { label: "Check balance", select: () => goto("BALANCE") },
    { label: "Send money", select: () => goto("SEND_MENU", { clear: true }) },
    { label: "Receive money", select: () => goto("RECEIVE") },
    { label: "Transaction history", select: () => goto("HISTORY") },
    { label: "My wallet address", select: () => goto("WALLET_ADDRESS") },
    { label: "Account settings", select: () => goto("SETTINGS") },
  ]),

  BALANCE: infoScreen("MAIN", balanceText),

  RECEIVE: menu(
    "required",
    "Receive money",
    [
      { label: "Show my wallet address", select: () => goto("RECEIVE_ADDRESS") },
      { label: "Show my phone number", select: () => goto("RECEIVE_PHONE") },
    ],
    { "0": () => goto("MAIN", { clear: true }) },
  ),
  RECEIVE_ADDRESS: infoScreen("RECEIVE", addressText),
  RECEIVE_PHONE: infoScreen("RECEIVE", (ctx) =>
    lines(`Your number: ${ctx.phone.e164}`, "Registered users can send you money using this number."),
  ),
  WALLET_ADDRESS: infoScreen("MAIN", addressText),

  HISTORY: {
    auth: "required",
    prompt: async (ctx) => {
      const onTheWay = await collectWaiting(ctx);
      await syncDeposits(ctx);
      const items = await ctx.deps.history.recent(ctx.userId!, HISTORY_PAGE);
      if (items.length === 0) return lines(onTheWay ?? "No transactions yet.", "0. Back");
      return lines(
        "Recent transactions:",
        ...items.map(
          (t, i) => `${i + 1}. ${t.direction === "in" ? "+" : "-"}${formatAmount(t.amount)} ${t.assetCode} ${STATUS_SHORT[t.status]}`,
        ),
        items.length === 1 ? "Reply 1 for details" : `Reply 1-${items.length} for details`,
        "0. Back",
      );
    },
    onInput: async (ctx, input) => {
      if (input === "0") return goto("MAIN", { clear: true });
      const items = await ctx.deps.history.recent(ctx.userId!, HISTORY_PAGE);
      const item = /^\d$/.test(input) ? items[Number(input) - 1] : undefined;
      if (!item) return goto("HISTORY", { notice: MSG.invalidChoice });
      return goto("HISTORY_DETAIL", { data: { historyItemId: item.id } });
    },
  },

  HISTORY_DETAIL: infoScreen("HISTORY", async (ctx) => {
    const items = await ctx.deps.history.recent(ctx.userId!, HISTORY_PAGE);
    const t = items.find((i) => i.id === ctx.data.historyItemId);
    if (!t) return "Transaction not found.";
    const who = counterpartyText(t);
    return lines(
      `${t.direction === "in" ? "Received" : "Sent"} ${formatAmount(t.amount)} ${t.assetCode}`,
      who && `${t.direction === "in" ? "From" : "To"} ${who}`,
      `${formatTime(t.createdAt)} UTC`,
      `Status: ${STATUS_LONG[t.status]}`,
      t.transactionHash && `Ref: ${t.transactionHash}`,
    );
  }),

  SETTINGS: menu(
    "required",
    "Account settings",
    [
      { label: "Account details", select: () => goto("SETTINGS_DETAILS") },
      { label: "Change PIN", select: () => goto("CHANGE_PIN", { clear: true }) },
      { label: "Log out", select: () => end("You have been logged out. Goodbye.") },
    ],
    { "0": () => goto("MAIN", { clear: true }) },
  ),

  // New PIN twice, then the current one: it is checked at the moment the change is saved, so a
  // phone left open at the menu can't be used to take the account over.
  CHANGE_PIN: {
    auth: "required",
    prompt: (ctx) => lines(`Choose a new ${pinRule(ctx.deps.pinPolicy)} PIN:`, "0. Back"),
    onInput: async (ctx, input) => {
      if (input === "0") return goto("SETTINGS", { clear: true });
      const created = await ctx.deps.pins.createPinHash(input);
      if (!created.ok) return goto("CHANGE_PIN", { notice: pinProblem(created.error, ctx.deps.pinPolicy) });
      return goto("CHANGE_PIN_REPEAT", { data: { pendingPinHash: created.pinHash } });
    },
  },

  CHANGE_PIN_REPEAT: {
    auth: "required",
    prompt: () => "Enter the new PIN again:",
    onInput: async (ctx, input) => {
      const pinHash = ctx.data.pendingPinHash;
      if (typeof pinHash === "string" && (await ctx.deps.pins.confirmsHash(pinHash, input))) return goto("CHANGE_PIN_CURRENT");
      return goto("CHANGE_PIN", { clear: true, notice: "PINs did not match. Try again." });
    },
  },

  CHANGE_PIN_CURRENT: {
    auth: "required",
    prompt: () => "Now enter your current PIN to save the change:",
    onInput: async (ctx, input) => {
      const pinHash = ctx.data.pendingPinHash;
      if (typeof pinHash !== "string") return goto("CHANGE_PIN", { clear: true });
      const r = await ctx.deps.auth.changePin(ctx.session, input, pinHash);
      if (r.ok) return end("Your PIN has been changed. Use the new one from now on, and never share it.");
      switch (r.reason) {
        case "incorrect_pin":
          return goto("CHANGE_PIN_CURRENT", { notice: attemptsNotice(r.attemptsRemaining) });
        case "locked":
          return end(lockedMessage(r.lockedUntil));
        case "same_pin":
          return goto("CHANGE_PIN", { clear: true, notice: "That is already your PIN. Choose a different one." });
        case "not_registered":
        case "session_expired":
        case "account_unavailable":
          return end("Your session has expired. Please dial again. Your PIN was not changed.");
      }
    },
  },

  SETTINGS_DETAILS: infoScreen("SETTINGS", async (ctx) => {
    const user = await ctx.deps.users.findById(ctx.userId!);
    const wallet = await activeWallet(ctx);
    return lines(
      `Number: ${ctx.phone.e164}`,
      `Country: ${SUPPORTED_COUNTRIES[ctx.phone.country].name}`,
      `Wallet: ${wallet ? "Active" : "Being set up"}`,
      `Network: Stellar ${ctx.deps.network === "testnet" ? "Testnet" : "Mainnet"}`,
      user?.createdAt && `Member since ${formatTime(user.createdAt).split(" ").slice(0, 2).join(" ")}`,
    );
  }),
};
