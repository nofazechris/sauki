import { Claimant, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { and, asc, eq, gt, isNotNull, isNull, lte } from "drizzle-orm";
import { recordAuditEvent } from "@/server/audit/audit";
import { reservedWallets, transactions, users, waitingPayments, wallets } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";
import { issueSigningAuthorization, type PlatformSigner, type WalletSigner } from "@/server/signing";
import type { StellarGateway } from "@/server/stellar/gateway";
import { toStellarAsset, transactionHashHex, type SupportedAssetCode } from "@/server/stellar/network";
import { SPONSORED_INNER_FEE, sponsorFee } from "@/server/stellar/sponsored-fee";

export const HOLD_DAYS = 7;
/** Each waiting payment locks 1 XLM of the funding account until it is settled. */
export const MAX_WAITING_PER_SENDER = 3;

/** Keeps claims and returns clear of the exact moment the right to the money changes hands. */
const EDGE_MS = 10_000;
/** A settling transaction is valid for this long, and is given up on after the same time again. */
const TX_SECONDS = 60;
/** Position of createClaimableBalance in the transaction built from `hold`. */
export const HOLD_OPERATION_INDEX = 1;

type SettleAs = "claimed" | "returned";
type Waiting = typeof waitingPayments.$inferSelect;

export interface WaitingSummary {
  readonly count: number;
  /** Set when exactly one payment is waiting. */
  readonly only: { readonly amount: string; readonly assetCode: string } | null;
}

export interface WaitingPaymentsDeps {
  readonly db: AppDatabase;
  readonly gateway: StellarGateway;
  readonly walletSigner: WalletSigner;
  readonly platformSigner: PlatformSigner;
  readonly holdSeconds?: number;
  readonly clock?: () => Date;
}

/**
 * Money sent to a phone number that isn't on Sauki yet.
 *
 *  1. A Stellar address is set aside for the number. Its owner gets that same address on joining.
 *  2. The payment is a Stellar claimable balance. For 7 days only that address can take it;
 *     afterwards only the sender can. Stellar enforces this: neither Sauki's database nor its
 *     funding account ever holds the money.
 *  3. When the owner joins, the money moves into their account. If they don't, it goes back.
 *
 * The funding account sponsors the 1 XLM reserve while the money waits, and gets it back after.
 */
export class WaitingPayments {
  constructor(private readonly deps: WaitingPaymentsDeps) {}

  private now(): Date {
    return this.deps.clock?.() ?? new Date();
  }

  /**
   * The address set aside for `phone`, or null if its owner has joined in the meantime.
   * Registration stores the user first and then looks here, and this stores the address first
   * and then looks for the user, so the two can never miss each other.
   */
  async reserveAddress(phone: string): Promise<string | null> {
    const { db, walletSigner } = this.deps;
    const find = async () => (await db.select().from(reservedWallets).where(eq(reservedWallets.phoneNumber, phone)).limit(1))[0];
    if (!(await find())) {
      const stellarPublicKey = await walletSigner.createKey();
      await db.insert(reservedWallets).values({ phoneNumber: phone, stellarPublicKey }).onConflictDoNothing();
    }
    const reserved = await find();
    const [joined] = await db.select({ id: users.id }).from(users).where(eq(users.phoneNumber, phone)).limit(1);
    return joined || !reserved ? null : reserved.stellarPublicKey;
  }

  async openCount(senderUserId: string): Promise<number> {
    const rows = await this.deps.db
      .select({ id: waitingPayments.transactionId })
      .from(waitingPayments)
      .innerJoin(transactions, eq(transactions.id, waitingPayments.transactionId))
      .where(and(eq(transactions.userId, senderUserId), eq(transactions.status, "successful"), eq(waitingPayments.status, "waiting")));
    return rows.length;
  }

  /** The operations that put money aside, for a transaction whose source is the sender. */
  hold(p: { sender: string; recipient: string; asset: SupportedAssetCode; amount: string }) {
    const { gateway, platformSigner } = this.deps;
    const expires = Math.floor(this.now().getTime() / 1000) + (this.deps.holdSeconds ?? HOLD_DAYS * 24 * 60 * 60);
    const beforeExpiry = Claimant.predicateBeforeAbsoluteTime(expires.toString());
    return {
      expiresAt: new Date(expires * 1000),
      operations: [
        Operation.beginSponsoringFutureReserves({ sponsoredId: p.sender, source: platformSigner.publicKey }),
        Operation.createClaimableBalance({
          asset: toStellarAsset(p.asset, gateway.network),
          amount: p.amount,
          claimants: [
            new Claimant(p.recipient, beforeExpiry),
            new Claimant(p.sender, Claimant.predicateNot(beforeExpiry)),
          ],
        }),
        Operation.endSponsoringFutureReserves({}),
      ],
    };
  }

  /** Saved before the payment is submitted. It counts only once that transaction is successful. */
  async record(p: { transactionId: string; recipientPhone: string; balanceId: string; expiresAt: Date }): Promise<void> {
    await this.deps.db.insert(waitingPayments).values(p);
  }

  /** What is waiting for a phone number, for the welcome screen. */
  async summaryFor(phone: string): Promise<WaitingSummary | null> {
    const rows = await this.waitingFor(phone);
    const [first] = rows;
    if (!first) return null;
    return { count: rows.length, only: rows.length === 1 ? { amount: first.tx.amount, assetCode: first.tx.assetCode } : null };
  }

  /** Moves everything waiting for this user into their account. Returns how many payments arrived. */
  async claimFor(userId: string): Promise<number> {
    const { db } = this.deps;
    const [owner] = await db
      .select({ phone: users.phoneNumber, publicKey: wallets.stellarPublicKey })
      .from(users)
      .innerJoin(wallets, eq(wallets.userId, users.id))
      .where(and(eq(users.id, userId), eq(wallets.provisioningStatus, "active")))
      .limit(1);
    if (!owner) return 0;
    let arrived = 0;
    for (const { waiting, tx } of await this.waitingFor(owner.phone)) {
      if (tx.destinationAddress !== owner.publicKey) continue; // set aside for another address: goes back to the sender
      if (await this.settle(waiting, { userId, publicKey: owner.publicKey }, "claimed")) arrived++;
    }
    return arrived;
  }

  /**
   * Background work: finishes claims for people who have joined, and returns money that nobody
   * claimed in time. Returns how many payments were settled.
   */
  async settleDue(): Promise<number> {
    const { db } = this.deps;
    let settled = 0;
    const joined = await db
      .selectDistinct({ userId: users.id })
      .from(waitingPayments)
      .innerJoin(users, eq(users.phoneNumber, waitingPayments.recipientPhone))
      .where(eq(waitingPayments.status, "waiting"))
      .limit(50);
    for (const { userId } of joined) settled += await this.claimFor(userId);

    const overdue = await db
      .select({ waiting: waitingPayments, tx: transactions })
      .from(waitingPayments)
      .innerJoin(transactions, eq(transactions.id, waitingPayments.transactionId))
      .where(
        and(
          eq(waitingPayments.status, "waiting"),
          eq(transactions.status, "successful"),
          lte(waitingPayments.expiresAt, new Date(this.now().getTime() - EDGE_MS)),
        ),
      )
      .limit(50);
    for (const { waiting, tx } of overdue) {
      if (tx.sourceAddress && (await this.settle(waiting, { userId: tx.userId, publicKey: tx.sourceAddress }, "returned"))) settled++;
    }
    return settled;
  }

  private waitingFor(phone: string) {
    return this.deps.db
      .select({ waiting: waitingPayments, tx: transactions })
      .from(waitingPayments)
      .innerJoin(transactions, eq(transactions.id, waitingPayments.transactionId))
      .where(
        and(
          eq(waitingPayments.recipientPhone, phone),
          eq(waitingPayments.status, "waiting"),
          eq(transactions.status, "successful"),
          gt(waitingPayments.expiresAt, new Date(this.now().getTime() + EDGE_MS)),
        ),
      )
      .orderBy(asc(waitingPayments.createdAt))
      .limit(20);
  }

  /**
   * Takes one waiting payment out for `by`. Only one attempt runs at a time: its hash is stored
   * before it is submitted, so an attempt that was cut off is looked up instead of repeated.
   */
  private async settle(row: Waiting, by: { userId: string; publicKey: string }, as: SettleAs): Promise<boolean> {
    const { db, gateway, walletSigner, platformSigner } = this.deps;
    if (row.settleHash && !(await this.clearEarlierAttempt(row))) {
      const [now] = await db.select().from(waitingPayments).where(eq(waitingPayments.transactionId, row.transactionId));
      return now?.status === as;
    }

    let sponsored;
    try {
      const tx = new TransactionBuilder(await gateway.loadAccount(by.publicKey), {
        fee: SPONSORED_INNER_FEE,
        networkPassphrase: gateway.network.networkPassphrase,
      })
        .addOperation(Operation.claimClaimableBalance({ balanceId: row.balanceId }))
        .setTimeout(TX_SECONDS)
        .build();
      const { publicKey, userId } = by;
      await walletSigner.sign(tx, issueSigningAuthorization({ purpose: "claim", publicKey, userId, transaction: tx }));
      sponsored = await sponsorFee(platformSigner, tx);
    } catch {
      return false; // nothing was submitted: tried again next time
    }

    const hash = transactionHashHex(sponsored);
    const [locked] = await db
      .update(waitingPayments)
      .set({ settleHash: hash, settleAs: as })
      .where(and(eq(waitingPayments.transactionId, row.transactionId), eq(waitingPayments.status, "waiting"), isNull(waitingPayments.settleHash)))
      .returning();
    if (!locked) return false; // another request is already on it

    const result = await gateway.submitTransaction(sponsored);
    if (result.status === "successful") {
      await this.finish(locked);
      return true;
    }
    if (result.status === "failed") await this.release(locked);
    return false; // "pending" keeps its hash and is looked up next time
  }

  /** True when an earlier attempt is known not to have happened, so a new one may start. */
  private async clearEarlierAttempt(row: Waiting): Promise<boolean> {
    const lookup = await this.deps.gateway.getTransaction(row.settleHash!).catch(() => null);
    if (!lookup) return false;
    if (lookup.status === "successful") {
      await this.finish(row);
      return false;
    }
    const canStillHappen = this.now().getTime() - row.updatedAt.getTime() < 2 * TX_SECONDS * 1000;
    if (lookup.status === "not_found" && canStillHappen) return false;
    await this.release(row);
    return true;
  }

  private async release(row: Waiting): Promise<void> {
    await this.deps.db
      .update(waitingPayments)
      .set({ settleHash: null, settleAs: null })
      .where(and(eq(waitingPayments.transactionId, row.transactionId), eq(waitingPayments.settleHash, row.settleHash!), eq(waitingPayments.status, "waiting")));
  }

  private async finish(row: Waiting): Promise<void> {
    const { db } = this.deps;
    const [done] = await db
      .update(waitingPayments)
      .set({ status: row.settleAs! })
      .where(and(eq(waitingPayments.transactionId, row.transactionId), eq(waitingPayments.status, "waiting"), isNotNull(waitingPayments.settleAs)))
      .returning();
    if (!done) return;
    const [recipient] = await db.select({ id: users.id }).from(users).where(eq(users.phoneNumber, row.recipientPhone)).limit(1);
    const claimed = row.settleAs === "claimed" && recipient;
    // From here on it is an ordinary payment between two users, in both histories.
    if (claimed) await db.update(transactions).set({ recipientUserId: recipient.id }).where(eq(transactions.id, row.transactionId));
    await recordAuditEvent(db, {
      userId: claimed ? recipient.id : null,
      eventType: claimed ? "waiting_payment.claimed" : "waiting_payment.returned",
      metadata: { transactionId: row.transactionId, transactionHash: row.settleHash },
    });
  }
}
