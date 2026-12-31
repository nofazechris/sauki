import { Operation, StrKey, TransactionBuilder } from "@stellar/stellar-sdk";
import { and, eq, gte, inArray, ne, sql } from "drizzle-orm";
import { recordAuditEvent } from "@/server/audit/audit";
import { toStroops, type BalanceReader } from "@/server/balances/balance-service";
import { transactions, wallets, type TransactionRecord, type Wallet } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";
import { exceedsLimits, NO_LIMITS, type PaymentLimits } from "@/server/payments/limits";
import type { PaymentFailure, PaymentOutcome, PaymentRequest, PaymentsPort } from "@/server/payments/port";
import { issueSigningAuthorization, SigningError, type PlatformSigner, type WalletSigner } from "@/server/signing";
import { HOLD_OPERATION_INDEX, MAX_WAITING_PER_SENDER, type WaitingPayments } from "@/server/payments/waiting-payments";
import type { StellarFailureCode } from "@/server/stellar/errors";
import type { StellarGateway } from "@/server/stellar/gateway";
import { toStellarAsset, transactionHashHex } from "@/server/stellar/network";
import { SPONSORED_INNER_FEE, sponsorFee } from "@/server/stellar/sponsored-fee";
import type { WalletProvisioningService } from "@/server/wallets/provisioning";

const AMOUNT_RE = /^\d{1,12}(\.\d{1,7})?$/;

export interface PaymentServiceDeps {
  readonly db: AppDatabase;
  readonly gateway: StellarGateway;
  readonly walletSigner: WalletSigner;
  /** Pays every payment's network fee, so users never need XLM to send dollars. */
  readonly platformSigner: PlatformSigner;
  readonly balances: BalanceReader;
  readonly trustlines: Pick<WalletProvisioningService, "ensureUsdcTrustline">;
  /** Sending to numbers that aren't on Sauki yet. Absent means it is turned off. */
  readonly waiting?: Pick<WaitingPayments, "reserveAddress" | "openCount" | "hold" | "record">;
  /** Closed-beta send limits. Absent means no limits. */
  readonly limits?: PaymentLimits;
  /** Seconds the transaction stays valid. After this it can never be applied. */
  readonly txTimeoutSeconds?: number;
  /** How long `send` keeps checking a timed-out submission before answering "pending". */
  readonly confirmWaitMs?: number;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly clock?: () => Date;
}

const FAILURE_FROM_STELLAR: Partial<Record<StellarFailureCode, PaymentFailure>> = {
  insufficient_balance: "insufficient_balance",
  source_no_trustline: "insufficient_balance",
  insufficient_reserve: "insufficient_xlm_reserve",
  destination_no_trustline: "recipient_no_trustline",
  destination_missing: "recipient_not_found",
  network_unavailable: "network_unavailable",
  memo_required: "memo_required",
};

/**
 * Outgoing payments (PRD §10, §12, §13.2), each from the sender's OWN Stellar account:
 *
 *  1. Idempotency: the (sender, key) pair is reserved in the database before anything is
 *     signed, so a repeated request returns the first result instead of paying twice.
 *  2. Server-side validation: recipient, asset (code + issuer), amount, live balances,
 *     reserve, recipient account and USDC trustline.
 *  3. Signing needs the fresh PIN proof, which `issueSigningAuthorization` burns.
 *  4. Sauki's funding account pays the network fee through a fee-bump. It can't change the payment.
 *  5. The hash is stored before submission, so an interrupted request can be reconciled.
 *  6. `successful` only after Horizon reports the transaction applied in a ledger.
 */
export class PaymentService implements PaymentsPort {
  constructor(private readonly deps: PaymentServiceDeps) {}

  private now(): Date {
    return this.deps.clock?.() ?? new Date();
  }

  async send(req: PaymentRequest): Promise<PaymentOutcome> {
    const { db, gateway } = this.deps;

    const existing = await this.findByKey(req.senderUserId, req.idempotencyKey);
    if (existing) return duplicateOf(existing);

    // ── Validate the request itself ──────────────────────────────────────────
    if (!AMOUNT_RE.test(req.amount) || toStroops(req.amount) <= 0n) return { status: "failed", reason: "rejected" };
    if (req.asset !== "XLM" && req.asset !== "USDC") return { status: "failed", reason: "rejected" };

    const sender = await this.activeWalletOf(req.senderUserId);
    if (!sender) return { status: "failed", reason: "sender_wallet_not_ready" };

    let destination: string;
    let recipientUserId: string | null = null;
    if (req.recipient.kind === "phone") {
      if (req.recipient.userId === req.senderUserId) return { status: "failed", reason: "rejected" };
      const w = await this.activeWalletOf(req.recipient.userId);
      if (!w) return { status: "failed", reason: "recipient_not_found" };
      destination = w.stellarPublicKey;
      recipientUserId = req.recipient.userId;
    } else if (req.recipient.kind === "new_number") {
      if (!this.deps.waiting) return { status: "failed", reason: "recipient_not_found" };
      const reserved = await this.deps.waiting.reserveAddress(req.recipient.phone);
      if (!reserved) return { status: "failed", reason: "recipient_just_joined" };
      if ((await this.deps.waiting.openCount(req.senderUserId)) >= MAX_WAITING_PER_SENDER) {
        return { status: "failed", reason: "too_many_waiting" };
      }
      destination = reserved;
    } else {
      if (!StrKey.isValidEd25519PublicKey(req.recipient.address)) return { status: "failed", reason: "recipient_not_found" };
      if (req.recipient.address === sender.stellarPublicKey) return { status: "failed", reason: "rejected" };
      destination = req.recipient.address;
      // An address that belongs to a registered user shows up in their history too.
      const [owner] = await db.select().from(wallets).where(eq(wallets.stellarPublicKey, destination)).limit(1);
      recipientUserId = owner?.userId ?? null;
    }

    const asset = toStellarAsset(req.asset, gateway.network);

    // ── Reserve the idempotency key (unique per sender) ──────────────────────
    const [row] = await db
      .insert(transactions)
      .values({
        userId: req.senderUserId,
        recipientUserId,
        transactionType: req.recipient.kind === "address" ? "send_external" : "send_phone",
        assetCode: req.asset,
        assetIssuer: req.asset === "XLM" ? null : gateway.network.usdc.issuer,
        amount: req.amount,
        sourceAddress: sender.stellarPublicKey,
        destinationAddress: destination,
        idempotencyKey: req.idempotencyKey,
        status: "pending",
      })
      .onConflictDoNothing({ target: [transactions.userId, transactions.idempotencyKey] })
      .returning();
    if (!row) {
      const winner = await this.findByKey(req.senderUserId, req.idempotencyKey);
      return winner ? duplicateOf(winner) : { status: "failed", reason: "rejected" };
    }

    // ── Beta limits. Checked after the row is saved, so the 24-hour total includes this
    // payment and any made at the same moment: concurrent payments can't both slip under. ──
    if (await this.overLimit(req)) return this.fail(row, "limit_exceeded");

    // ── Check live on-chain state before signing ─────────────────────────────
    let precheck: PaymentFailure | null;
    try {
      precheck = await this.precheck(req, sender.stellarPublicKey, destination, recipientUserId);
    } catch {
      precheck = "network_unavailable";
    }
    if (precheck) return this.fail(row, precheck);

    // ── Build, sign (needs the PIN proof), record hash, submit ───────────────
    const held =
      req.recipient.kind === "new_number"
        ? this.deps.waiting!.hold({ sender: sender.stellarPublicKey, recipient: destination, asset: req.asset, amount: req.amount })
        : null;
    let tx;
    try {
      const source = await gateway.loadAccount(sender.stellarPublicKey);
      const builder = new TransactionBuilder(source, {
        fee: SPONSORED_INNER_FEE,
        networkPassphrase: gateway.network.networkPassphrase,
      });
      for (const op of held?.operations ?? [Operation.payment({ destination, asset, amount: req.amount })]) builder.addOperation(op);
      tx = builder.setTimeout(this.deps.txTimeoutSeconds ?? 60).build();
    } catch {
      return this.fail(row, "network_unavailable");
    }

    let sponsored;
    try {
      await this.deps.walletSigner.sign(
        tx,
        issueSigningAuthorization({
          purpose: held ? "hold" : "payment",
          publicKey: sender.stellarPublicKey,
          userId: req.senderUserId,
          transaction: tx,
          pinVerification: req.pinVerification,
        }),
      );
      if (held && req.recipient.kind === "new_number") {
        await this.deps.platformSigner.sign(tx); // lends the reserve while the money waits
        await this.deps.waiting!.record({
          transactionId: row.id,
          recipientPhone: req.recipient.phone,
          balanceId: tx.getClaimableBalanceId(HOLD_OPERATION_INDEX),
          expiresAt: held.expiresAt,
        });
      }
      sponsored = await sponsorFee(this.deps.platformSigner, tx);
    } catch (err) {
      if (err instanceof SigningError) return this.fail(row, "rejected");
      throw err;
    }

    const hash = transactionHashHex(sponsored);
    await db.update(transactions).set({ stellarTransactionHash: hash, submittedAt: this.now() }).where(eq(transactions.id, row.id));

    const result = await gateway.submitTransaction(sponsored);
    if (result.status === "successful") return this.succeed(row, hash);
    if (result.status === "failed") return this.fail(row, FAILURE_FROM_STELLAR[result.error.code] ?? "rejected", hash);

    // Outcome unknown: keep checking briefly, then report pending (never success).
    const deadline = Date.now() + (this.deps.confirmWaitMs ?? 6000);
    const sleep = this.deps.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
    while (Date.now() < deadline) {
      await sleep(1500);
      const lookup = await gateway.getTransaction(hash).catch(() => null);
      if (lookup?.status === "successful") return this.succeed(row, hash);
      if (lookup?.status === "failed") return this.fail(row, "rejected", hash);
    }
    await recordAuditEvent(db, { userId: req.senderUserId, eventType: "payment.pending", metadata: { transactionHash: hash } });
    return { status: "pending", transactionHash: hash };
  }

  /**
   * Settles payments whose outcome was unknown when the user was answered. A transaction not
   * found after its time bound (plus margin) can never be applied, so it is marked failed.
   * Run periodically by the background job.
   */
  async reconcilePending(): Promise<number> {
    const { db, gateway } = this.deps;
    const now = this.now();
    const expiredBefore = new Date(now.getTime() - ((this.deps.txTimeoutSeconds ?? 60) + 60) * 1000);
    const rows = await db
      .select()
      .from(transactions)
      .where(and(eq(transactions.status, "pending"), ne(transactions.transactionType, "deposit")))
      .limit(100);
    let settled = 0;
    for (const row of rows) {
      if (!row.stellarTransactionHash) {
        // Never submitted (e.g. the process stopped before signing): safe to fail once stale.
        if (row.createdAt < expiredBefore) {
          await this.fail(row, "rejected");
          settled++;
        }
        continue;
      }
      const lookup = await gateway.getTransaction(row.stellarTransactionHash).catch(() => null);
      if (!lookup) continue; // Horizon unreachable: try again next run
      if (lookup.status === "successful") await this.succeed(row, row.stellarTransactionHash);
      else if (lookup.status === "failed") await this.fail(row, "rejected", row.stellarTransactionHash);
      else if (row.submittedAt && row.submittedAt < expiredBefore) await this.fail(row, "expired", row.stellarTransactionHash);
      else continue;
      settled++;
    }
    return settled;
  }

  private async precheck(
    req: PaymentRequest,
    senderKey: string,
    destination: string,
    recipientUserId: string | null,
  ): Promise<PaymentFailure | null> {
    const { gateway, balances } = this.deps;
    const bal = await balances.getBalances(senderKey);
    if (!bal) return "sender_wallet_not_ready";
    const amount = toStroops(req.amount);
    const available = req.asset === "XLM" ? bal.xlm.available : bal.usdc?.available;
    if (available === undefined || amount > toStroops(available)) return "insufficient_balance";

    // The recipient's account is opened, ready for USDC, when they join.
    if (req.recipient.kind === "new_number") return null;

    const dest = await gateway.getAccount(destination);
    if (!dest) return "recipient_not_found";
    if (req.asset === "USDC") {
      const { code, issuer } = gateway.network.usdc;
      const trusted = dest.balances.some((b) => b.assetCode === code && b.assetIssuer === issuer);
      if (!trusted) {
        // Our own users get the trustline added for them; external wallets must add it themselves.
        const repaired = recipientUserId ? await this.deps.trustlines.ensureUsdcTrustline(recipientUserId) : false;
        if (!repaired) return "recipient_no_trustline";
      }
    }
    return null;
  }

  private async overLimit(req: PaymentRequest): Promise<boolean> {
    const limits = (this.deps.limits ?? NO_LIMITS)[req.asset];
    if (limits.perPayment === null && limits.daily === null) return false;
    const since = new Date(this.now().getTime() - 24 * 60 * 60 * 1000);
    const [{ total } = { total: "0" }] = await this.deps.db
      .select({ total: sql<string>`coalesce(sum(${transactions.amount}), 0)::text` })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, req.senderUserId),
          eq(transactions.assetCode, req.asset),
          ne(transactions.transactionType, "deposit"),
          inArray(transactions.status, ["pending", "successful"]),
          gte(transactions.createdAt, since),
        ),
      );
    return exceedsLimits(limits, req.amount, trimDecimal(total));
  }

  private async activeWalletOf(userId: string): Promise<Wallet | null> {
    const [w] = await this.deps.db
      .select()
      .from(wallets)
      .where(and(eq(wallets.userId, userId), eq(wallets.provisioningStatus, "active")))
      .limit(1);
    return w ?? null;
  }

  private async findByKey(userId: string, key: string): Promise<TransactionRecord | null> {
    const [row] = await this.deps.db
      .select()
      .from(transactions)
      .where(and(eq(transactions.userId, userId), eq(transactions.idempotencyKey, key)))
      .limit(1);
    return row ?? null;
  }

  private async succeed(row: TransactionRecord, hash: string): Promise<PaymentOutcome> {
    await this.deps.db
      .update(transactions)
      .set({ status: "successful", stellarTransactionHash: hash, confirmedAt: this.now(), failureReason: null })
      .where(eq(transactions.id, row.id));
    await recordAuditEvent(this.deps.db, {
      userId: row.userId,
      eventType: "payment.sent",
      metadata: { transactionId: row.id, transactionHash: hash, asset: row.assetCode, amount: row.amount },
    });
    return { status: "successful", transactionHash: hash };
  }

  private async fail(row: TransactionRecord, reason: PaymentFailure, hash?: string): Promise<PaymentOutcome> {
    await this.deps.db
      .update(transactions)
      .set({ status: "failed", failureReason: reason, ...(hash ? { stellarTransactionHash: hash } : {}) })
      .where(eq(transactions.id, row.id));
    await recordAuditEvent(this.deps.db, {
      userId: row.userId,
      eventType: "payment.failed",
      metadata: { transactionId: row.id, reason, transactionHash: hash ?? null },
    });
    return { status: "failed", reason };
  }
}

/** Postgres sums can carry more than 7 decimal places; amounts never do, so trimming is exact. */
function trimDecimal(v: string): string {
  const [whole = "0", frac = ""] = v.split(".");
  return frac ? `${whole}.${frac.slice(0, 7)}` : whole;
}

function duplicateOf(row: TransactionRecord): PaymentOutcome {
  return { status: "duplicate", transactionHash: row.stellarTransactionHash };
}
