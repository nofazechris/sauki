import type { Wallet } from "@/server/db/schema";
import { lines } from "@/server/ussd/text";
import { end, goto, type FlowContext, type StateHandler, type Step } from "@/server/ussd/types";

export const MSG = {
  invalidChoice: "Invalid choice.",
  walletPending: "Your wallet is still being set up. Please try again in a minute.",
  notRegistered: "This number is not registered. Dial again and choose 1 to create an account.",
  unavailable: "Service temporarily unavailable. Please try again.",
  accountUnavailable: "This account is not available. Please contact support.",
} as const;

export function lockedMessage(until: Date): string {
  const hh = String(until.getUTCHours()).padStart(2, "0");
  const mm = String(until.getUTCMinutes()).padStart(2, "0");
  return `Too many wrong PINs. Your account is locked until ${hh}:${mm} UTC.`;
}

export function attemptsNotice(n: number): string {
  return `Wrong PIN. ${n} attempt${n === 1 ? "" : "s"} left.`;
}

/** The logged-in user's wallet when it is ready to use, else null. */
export async function activeWallet(ctx: FlowContext): Promise<Wallet | null> {
  if (!ctx.userId) return null;
  const w = await ctx.deps.users.findWallet(ctx.userId);
  return w && w.provisioningStatus === "active" ? w : null;
}

/** A read-only screen: shows `render`, "0" returns to `back`, "00" to the main menu. */
export function infoScreen(back: string, render: (ctx: FlowContext) => string | Promise<string>): StateHandler {
  return {
    auth: "required",
    prompt: async (ctx) => lines(await render(ctx), "0. Back"),
    onInput: (ctx, input): Step => {
      if (input === "0") return goto(back);
      if (input === "00") return goto("MAIN", { clear: true });
      return goto(ctx.session.currentState, { notice: MSG.invalidChoice });
    },
  };
}

/** Numbered menu: maps "1", "2", ... to steps; anything else repeats the menu. */
export function menu(
  auth: StateHandler["auth"],
  title: string | ((ctx: FlowContext) => string | Promise<string>),
  options: { label: string; select: (ctx: FlowContext) => Step | Promise<Step> }[],
  extra: Record<string, (ctx: FlowContext) => Step | Promise<Step>> = {},
): StateHandler {
  return {
    auth,
    prompt: async (ctx) =>
      lines(typeof title === "string" ? title : await title(ctx), ...options.map((o, i) => `${i + 1}. ${o.label}`), ...Object.keys(extra).map((k) => extraLabel(k))),
    onInput: (ctx, input) => {
      const idx = Number(input) - 1;
      if (/^\d+$/.test(input) && options[idx]) return options[idx].select(ctx);
      if (extra[input]) return extra[input](ctx);
      return goto(ctx.session.currentState, { notice: MSG.invalidChoice });
    },
  };
}

function extraLabel(key: string): string {
  return key === "0" ? "0. Back" : `${key}. More`;
}

export { end, goto };
