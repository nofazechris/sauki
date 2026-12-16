import { toStroops } from "@/server/balances/balance-service";

/** Send limits per asset, as decimal strings. null means no limit. */
export interface AssetLimits {
  readonly perPayment: string | null;
  /** Rolling 24 hours, counting pending and successful outgoing payments. */
  readonly daily: string | null;
}

export interface PaymentLimits {
  readonly USDC: AssetLimits;
  readonly XLM: AssetLimits;
}

export const NO_LIMITS: PaymentLimits = {
  USDC: { perPayment: null, daily: null },
  XLM: { perPayment: null, daily: null },
};

/** True when `amount` alone, or `sentLast24h` (which already includes it), breaks a limit. */
export function exceedsLimits(limits: AssetLimits, amount: string, sentLast24h: string): boolean {
  if (limits.perPayment !== null && toStroops(amount) > toStroops(limits.perPayment)) return true;
  if (limits.daily !== null && toStroops(sentLast24h) > toStroops(limits.daily)) return true;
  return false;
}
