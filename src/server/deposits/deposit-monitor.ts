import { and, eq, inArray, ne } from "drizzle-orm";
import { recordAuditEvent } from "@/server/audit/audit";
import { transactions, wallets, type Wallet } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";
import type { IncomingPayment, StellarGateway } from "@/server/stellar/gateway";

export interface DepositMonitorDeps {
  readonly db: AppDatabase;
  readonly gateway: StellarGateway;
  /** Platform funding account: its createAccount at provisioning is setup, not a deposit. */
  readonly platformPublicKey: string;
  readonly pageSize?: number;
}

/**
 * Detects deposits from external Stellar wallets (PRD §9.1).
 *
 * For each wallet it reads Horizon's payments feed after the stored cursor. Horizon only
 * lists operations in closed ledgers, so every deposit recorded here is already confirmed;
 * an unconfirmed deposit is simply not visible yet. Re-runs are safe: deposits are unique
 * by Horizon operation id, and the cursor only moves forward.
 */
export class DepositMonitor {
  constructor(private readonly deps: DepositMonitorDeps) {}

  /** Checks every active wallet. Returns how many new deposits were recorded. */
  async syncAll(): Promise<number> {
    const active = await this.deps.db.select().from(wallets).where(eq(wallets.provisioningStatus, "active"));
    let total = 0;
    for (const w of active) {
      try {
        total += await this.syncWallet(w);
      } catch {
        // Horizon trouble for one wallet must not stop the others; retried next run.
      }
    }
    return total;
  }

  async syncUser(userId: string): Promise<number> {
    const [w] = await this.deps.db.select().from(wallets).where(eq(wallets.userId, userId)).limit(1);
    return w && w.provisioningStatus === "active" ? this.syncWallet(w) : 0;
  }

  async syncWallet(wallet: Wallet): Promise<number> {
    const { db, gateway } = this.deps;
    const pageSize = this.deps.pageSize ?? 50;
    let cursor = wallet.depositCursor;
    let recorded = 0;

    for (;;) {
      const page = await gateway.listIncomingPayments(wallet.stellarPublicKey, cursor, pageSize);
      if (page.length === 0) break;

      // Our own outgoing payments (including transfers between users) are already in history.
      const hashes = [...new Set(page.map((p) => p.transactionHash))];
      const ours = await db
        .select({ hash: transactions.stellarTransactionHash })
        .from(transactions)
        .where(and(inArray(transactions.stellarTransactionHash, hashes), ne(transactions.transactionType, "deposit")));
      const ourHashes = new Set(ours.map((o) => o.hash));

      for (const p of page) {
        if (this.isDeposit(p, wallet) && !ourHashes.has(p.transactionHash)) {
          const inserted = await db
            .insert(transactions)
            .values({
              userId: wallet.userId,
              transactionType: "deposit",
              assetCode: p.assetCode,
              assetIssuer: p.assetIssuer,
              amount: p.amount,
              sourceAddress: p.from,
              destinationAddress: p.to,
              stellarTransactionHash: p.transactionHash,
              stellarOperationId: p.operationId,
              status: "successful",
              confirmedAt: p.createdAt,
              createdAt: p.createdAt,
            })
            .onConflictDoNothing({ target: transactions.stellarOperationId })
            .returning({ id: transactions.id });
          if (inserted.length > 0) {
            recorded++;
            await recordAuditEvent(db, {
              userId: wallet.userId,
              eventType: "deposit.received",
              metadata: { asset: p.assetCode, amount: p.amount, transactionHash: p.transactionHash, from: p.from },
            });
          }
        }
        cursor = p.pagingToken;
      }
      await db.update(wallets).set({ depositCursor: cursor }).where(eq(wallets.id, wallet.id));
      if (page.length < pageSize) break;
    }
    return recorded;
  }

  private isDeposit(p: IncomingPayment, wallet: Wallet): boolean {
    if (p.kind === "other" || p.to !== wallet.stellarPublicKey || p.from === wallet.stellarPublicKey) return false;
    if (p.kind === "create_account" && p.from === this.deps.platformPublicKey) return false;
    // Only supported assets, identified by code AND issuer (PRD §8.4).
    const { code, issuer } = this.deps.gateway.network.usdc;
    const supported = (p.assetCode === "XLM" && p.assetIssuer === null) || (p.assetCode === code && p.assetIssuer === issuer);
    return supported && Number(p.amount) > 0;
  }
}
