import type { StellarGateway } from "@/server/stellar/gateway";
import { minimumBalanceXlm } from "@/server/stellar/network";

export interface AssetBalance {
  /** Everything on the account. */
  readonly total: string;
  /** What can actually be sent now. */
  readonly available: string;
}

export interface WalletBalances {
  /** XLM `total - available` is the network reserve plus open-offer liabilities. */
  readonly xlm: AssetBalance & { readonly reserved: string };
  /** null when the account has no USDC trustline (cannot hold USDC yet). */
  readonly usdc: AssetBalance | null;
}

export interface BalanceReader {
  /** null when the account does not exist on-chain yet. */
  getBalances(publicKey: string): Promise<WalletBalances | null>;
}

const STROOPS = 10_000_000n;

/** Exact 7-decimal arithmetic: Stellar amounts must not go through floating point. */
export function toStroops(amount: string): bigint {
  const [whole = "0", frac = ""] = amount.split(".");
  return BigInt(whole) * STROOPS + BigInt((frac + "0000000").slice(0, 7));
}

export function fromStroops(stroops: bigint): string {
  const neg = stroops < 0n;
  const abs = neg ? -stroops : stroops;
  return `${neg ? "-" : ""}${abs / STROOPS}.${(abs % STROOPS).toString().padStart(7, "0")}`;
}

/**
 * Reads balances from Horizon every time: Stellar is the source of truth (PRD §11).
 * Spendable XLM excludes the minimum reserve ((2 + subentries) × 0.5 XLM) and liabilities.
 */
export class BalanceService implements BalanceReader {
  constructor(private readonly gateway: StellarGateway) {}

  async getBalances(publicKey: string): Promise<WalletBalances | null> {
    const account = await this.gateway.getAccount(publicKey);
    if (!account) return null;
    const { code, issuer } = this.gateway.network.usdc;

    const native = account.balances.find((b) => b.assetIssuer === null);
    const xlmTotal = toStroops(native?.balance ?? "0");
    const reserve = toStroops(minimumBalanceXlm(account.subentryCount).toFixed(7));
    const xlmLocked = reserve + toStroops(native?.sellingLiabilities ?? "0");
    const xlmAvailable = xlmTotal > xlmLocked ? xlmTotal - xlmLocked : 0n;

    // Match code AND issuer: a look-alike "USDC" from another issuer is not USDC (PRD §8.4).
    const usdcLine = account.balances.find((b) => b.assetCode === code && b.assetIssuer === issuer);
    const usdc = usdcLine
      ? (() => {
          const total = toStroops(usdcLine.balance);
          const avail = total - toStroops(usdcLine.sellingLiabilities);
          return { total: fromStroops(total), available: fromStroops(avail > 0n ? avail : 0n) };
        })()
      : null;

    return {
      xlm: {
        total: fromStroops(xlmTotal),
        available: fromStroops(xlmAvailable),
        reserved: fromStroops(xlmTotal - xlmAvailable),
      },
      usdc,
    };
  }
}
