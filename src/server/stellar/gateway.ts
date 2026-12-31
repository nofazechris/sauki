import {
  AccountRequiresMemoError,
  Horizon,
  NetworkError,
  NotFoundError,
  FeeBumpTransaction,
  type Transaction,
  type TransactionSource,
} from "@stellar/stellar-sdk";
import { transactionHashHex, type StellarNetworkConfig } from "@/server/stellar/network";
import { classifyResultCodes, StellarError } from "@/server/stellar/errors";

export interface BalanceLine {
  /** "XLM" for the native asset. */
  readonly assetCode: string;
  /** null for native XLM. */
  readonly assetIssuer: string | null;
  readonly balance: string;
  /** Amount locked by open offers (not spendable). */
  readonly sellingLiabilities: string;
}

export interface AccountSnapshot {
  readonly accountId: string;
  readonly subentryCount: number;
  readonly balances: readonly BalanceLine[];
}

/**
 * Outcome of a submission. `pending` means Horizon did not answer in time: the transaction
 * may still be applied, so callers must confirm by hash before treating it as failed.
 */
export type SubmitResult =
  | { readonly status: "successful"; readonly hash: string; readonly ledger: number }
  | { readonly status: "failed"; readonly hash: string; readonly error: StellarError }
  | { readonly status: "pending"; readonly hash: string };

export type TransactionLookup =
  | { readonly status: "successful"; readonly hash: string; readonly ledger: number }
  | { readonly status: "failed"; readonly hash: string; readonly ledger: number }
  | { readonly status: "not_found"; readonly hash: string };

/** A confirmed operation that moved funds INTO an account (payment, path payment or account creation). */
export interface IncomingPayment {
  /** Horizon operation id: unique, used to dedupe deposits. */
  readonly operationId: string;
  readonly pagingToken: string;
  /** "other": an unrelated operation; carries no funds, only advances the cursor. */
  readonly kind: "payment" | "path_payment" | "create_account" | "other";
  readonly from: string;
  readonly to: string;
  /** "XLM" for native. */
  readonly assetCode: string;
  readonly assetIssuer: string | null;
  readonly amount: string;
  readonly transactionHash: string;
  readonly createdAt: Date;
}

/** Everything the backend needs from Stellar. A fake implements this in tests. */
export interface StellarGateway {
  readonly network: StellarNetworkConfig;
  /** Sequence-aware account for building transactions. Throws if it does not exist. */
  loadAccount(publicKey: string): Promise<TransactionSource>;
  /** Snapshot of on-chain state, or null when the account does not exist. */
  getAccount(publicKey: string): Promise<AccountSnapshot | null>;
  submitTransaction(tx: Transaction | FeeBumpTransaction): Promise<SubmitResult>;
  getTransaction(hash: string): Promise<TransactionLookup>;
  /**
   * Incoming payments to `publicKey` after `cursor` (oldest first). Horizon only lists
   * operations from closed ledgers and, by default, successful transactions, so every
   * record returned is already confirmed on-chain.
   */
  listIncomingPayments(publicKey: string, cursor: string | null, limit: number): Promise<IncomingPayment[]>;
  /** Testnet only. */
  fundWithFriendbot(publicKey: string): Promise<void>;
}

export class HorizonGateway implements StellarGateway {
  private readonly server: Horizon.Server;

  constructor(public readonly network: StellarNetworkConfig) {
    this.server = new Horizon.Server(network.horizonUrl, { appName: "sauki" });
  }

  async loadAccount(publicKey: string): Promise<TransactionSource> {
    try {
      return await this.server.loadAccount(publicKey);
    } catch (err) {
      throw toStellarError(err, "Could not load the Stellar account");
    }
  }

  async getAccount(publicKey: string): Promise<AccountSnapshot | null> {
    try {
      const acc = await this.server.accounts().accountId(publicKey).call();
      return {
        accountId: acc.account_id,
        subentryCount: acc.subentry_count,
        balances: acc.balances.map((b) => ({
          assetCode: b.asset_type === "native" ? "XLM" : "asset_code" in b ? b.asset_code : b.asset_type,
          assetIssuer: b.asset_type === "native" ? null : "asset_issuer" in b ? b.asset_issuer : null,
          balance: b.balance,
          sellingLiabilities: "selling_liabilities" in b ? b.selling_liabilities : "0.0000000",
        })),
      };
    } catch (err) {
      if (err instanceof NotFoundError) return null;
      throw toStellarError(err, "Could not read the Stellar account");
    }
  }

  async submitTransaction(tx: Transaction | FeeBumpTransaction): Promise<SubmitResult> {
    const hash = transactionHashHex(tx);
    try {
      const res = await this.server.submitTransaction(tx, { skipMemoRequiredCheck: false });
      return res.successful
        ? { status: "successful", hash, ledger: res.ledger }
        : { status: "failed", hash, error: new StellarError("unknown", "Transaction was not successful") };
    } catch (err) {
      // The SDK checks this before sending (SEP-29), so nothing was submitted.
      if (err instanceof AccountRequiresMemoError) {
        return { status: "failed", hash, error: new StellarError("memo_required", "The recipient needs a memo") };
      }
      if (err instanceof NetworkError) {
        const status = err.response?.status;
        const data = err.response?.data;
        const codes = data && "extras" in data ? data.extras?.result_codes : undefined;
        if (status === 400 && codes) {
          // For a fee-bump, the reason sits on the inner transaction when that is what failed.
          const inner = "inner_transaction" in codes ? (codes.inner_transaction as string | undefined) : undefined;
          // The fee-bump itself was refused: the funding account ran dry, not the user's wallet.
          if (!inner && tx instanceof FeeBumpTransaction && codes.transaction === "tx_insufficient_balance") {
            console.error("[stellar] the funding account cannot pay network fees: top it up");
            return { status: "failed", hash, error: new StellarError("network_unavailable", "Fee payer has no funds", { transaction: codes.transaction }) };
          }
          const normalised = { transaction: inner ?? codes.transaction, operations: codes.operations };
          return {
            status: "failed",
            hash,
            error: new StellarError(classifyResultCodes(normalised), "Stellar rejected the transaction", normalised),
          };
        }
      }
      // 504 timeouts, 5xx and connection errors: outcome unknown. Confirm by hash later.
      return { status: "pending", hash };
    }
  }

  async getTransaction(hash: string): Promise<TransactionLookup> {
    try {
      const tx = await this.server.transactions().transaction(hash).call();
      return tx.successful
        ? { status: "successful", hash, ledger: tx.ledger_attr }
        : { status: "failed", hash, ledger: tx.ledger_attr };
    } catch (err) {
      if (err instanceof NotFoundError) return { status: "not_found", hash };
      throw toStellarError(err, "Could not look up the transaction");
    }
  }

  async listIncomingPayments(publicKey: string, cursor: string | null, limit: number): Promise<IncomingPayment[]> {
    let page;
    try {
      let q = this.server.payments().forAccount(publicKey).order("asc").limit(limit);
      if (cursor) q = q.cursor(cursor);
      page = await q.call();
    } catch (err) {
      if (err instanceof NotFoundError) return [];
      throw toStellarError(err, "Could not read payments");
    }
    const out: IncomingPayment[] = [];
    for (const r of page.records) {
      if (!r.transaction_successful) continue;
      const base = { operationId: r.id, pagingToken: r.paging_token, transactionHash: r.transaction_hash, createdAt: new Date(r.created_at) };
      if (r.type === "create_account") {
        if (r.account !== publicKey) continue;
        out.push({ ...base, kind: "create_account", from: r.funder, to: r.account, assetCode: "XLM", assetIssuer: null, amount: r.starting_balance });
      } else if (r.type === "payment" || r.type === "path_payment_strict_receive" || r.type === "path_payment_strict_send") {
        if (r.to !== publicKey) continue;
        const native = r.asset_type === "native";
        out.push({
          ...base,
          kind: r.type === "payment" ? "payment" : "path_payment",
          from: r.from,
          to: r.to,
          assetCode: native ? "XLM" : (r.asset_code ?? ""),
          assetIssuer: native ? null : (r.asset_issuer ?? null),
          amount: r.amount,
        });
      } else {
        // Other operation types (e.g. account_merge) still advance the cursor via the last record.
        out.push({ ...base, kind: "other", from: "", to: "", assetCode: "", assetIssuer: null, amount: "0" });
      }
    }
    return out;
  }

  async fundWithFriendbot(publicKey: string): Promise<void> {
    if (!this.network.friendbotUrl) throw new StellarError("unknown", "Friendbot is only available on Testnet");
    const res = await fetch(`${this.network.friendbotUrl}?addr=${encodeURIComponent(publicKey)}`);
    if (!res.ok) throw new StellarError("network_unavailable", `Friendbot request failed (${res.status})`);
  }
}

function toStellarError(err: unknown, message: string): StellarError {
  if (err instanceof StellarError) return err;
  return new StellarError("network_unavailable", message);
}

/** Polls Horizon until a submitted-but-unconfirmed transaction is found or its time bound passes. */
export async function confirmTransaction(
  gateway: StellarGateway,
  hash: string,
  opts: { maxTimeUnix: number; intervalMs?: number; now?: () => number; sleep?: (ms: number) => Promise<void> },
): Promise<TransactionLookup> {
  const now = opts.now ?? (() => Math.floor(Date.now() / 1000));
  const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const interval = opts.intervalMs ?? 2000;
  // Keep polling a few seconds past the bound: the ledger that closes at max_time can still include it.
  const deadline = opts.maxTimeUnix + 10;
  for (;;) {
    let lookup: TransactionLookup | null = null;
    try {
      lookup = await gateway.getTransaction(hash);
    } catch {
      lookup = null; // Horizon unavailable: keep trying until the deadline.
    }
    if (lookup && lookup.status !== "not_found") return lookup;
    if (now() > deadline) return { status: "not_found", hash };
    await sleep(interval);
  }
}
