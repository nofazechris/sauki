import { and, desc, eq, gte, ne, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { transactions, users, waitingPayments } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";
import type { PaymentRecipient } from "@/server/payments/port";

export interface HistoryItem {
  readonly id: string;
  readonly direction: "in" | "out";
  readonly assetCode: string;
  readonly amount: string;
  readonly createdAt: Date;
  /** "waiting"/"returned": sent to a number that wasn't on Sauki, and what became of it. */
  readonly status: "pending" | "successful" | "failed" | "waiting" | "returned";
  /** Counterparty: a phone number (internal transfers) or Stellar address (external). */
  readonly counterparty: { readonly kind: "phone"; readonly value: string } | { readonly kind: "address"; readonly value: string } | null;
  readonly transactionHash: string | null;
}

/** Why sending now could pay twice. */
export type ResendRisk =
  /** An earlier payment has no final result yet. */
  | { readonly kind: "pending" }
  /** The very same payment went through moments ago. */
  | { readonly kind: "repeat"; readonly sentAt: Date };

export interface HistoryReader {
  recent(userId: string, limit: number): Promise<HistoryItem[]>;
  /** Checked before a payment is confirmed, for senders whose last session dropped. */
  resendRisk(userId: string, payment: { recipient: PaymentRecipient; asset: string; amount: string }, now: Date): Promise<ResendRisk | null>;
}

/** Sending the same amount to the same person within this time asks first. */
const REPEAT_WINDOW_MS = 10 * 60_000;

const sender = alias(users, "sender");
const recipient = alias(users, "recipient");

/**
 * Transaction history (PRD §12): the user's own sends and deposits, plus transfers other
 * registered users sent them.
 */
export class HistoryService implements HistoryReader {
  constructor(private readonly db: AppDatabase) {}

  async recent(userId: string, limit: number): Promise<HistoryItem[]> {
    const rows = await this.db
      .select({
        tx: transactions,
        senderPhone: sender.phoneNumber,
        recipientPhone: recipient.phoneNumber,
        heldFor: waitingPayments.recipientPhone,
        held: waitingPayments.status,
      })
      .from(transactions)
      .leftJoin(sender, eq(sender.id, transactions.userId))
      .leftJoin(recipient, eq(recipient.id, transactions.recipientUserId))
      .leftJoin(waitingPayments, eq(waitingPayments.transactionId, transactions.id))
      .where(or(eq(transactions.userId, userId), eq(transactions.recipientUserId, userId)))
      .orderBy(desc(transactions.createdAt))
      .limit(limit);

    return rows.map(({ tx, senderPhone, recipientPhone, heldFor, held }): HistoryItem => {
      const isDeposit = tx.transactionType === "deposit";
      const incoming = isDeposit || tx.recipientUserId === userId;
      let counterparty: HistoryItem["counterparty"] = null;
      if (isDeposit && tx.sourceAddress) counterparty = { kind: "address", value: tx.sourceAddress };
      else if (incoming && senderPhone) counterparty = { kind: "phone", value: senderPhone };
      else if (tx.transactionType === "send_phone" && (recipientPhone ?? heldFor)) counterparty = { kind: "phone", value: (recipientPhone ?? heldFor)! };
      else if (tx.destinationAddress) counterparty = { kind: "address", value: tx.destinationAddress };

      return {
        id: tx.id,
        direction: incoming ? "in" : "out",
        assetCode: tx.assetCode,
        amount: tx.amount,
        createdAt: tx.createdAt,
        status: tx.status === "successful" && (held === "waiting" || held === "returned") ? held : tx.status,
        counterparty,
        transactionHash: tx.stellarTransactionHash,
      };
    });
  }

  async resendRisk(
    userId: string,
    { recipient: to, asset, amount }: { recipient: PaymentRecipient; asset: string; amount: string },
    now: Date,
  ): Promise<ResendRisk | null> {
    const sentByUser = and(eq(transactions.userId, userId), ne(transactions.transactionType, "deposit"));
    const [pending] = await this.db
      .select({ id: transactions.id })
      .from(transactions)
      .where(and(sentByUser, eq(transactions.status, "pending")))
      .limit(1);
    if (pending) return { kind: "pending" };

    const [same] = await this.db
      .select({ sentAt: transactions.createdAt })
      .from(transactions)
      .leftJoin(waitingPayments, eq(waitingPayments.transactionId, transactions.id))
      .where(
        and(
          sentByUser,
          eq(transactions.status, "successful"),
          eq(transactions.assetCode, asset),
          eq(transactions.amount, amount),
          to.kind === "phone"
            ? eq(transactions.recipientUserId, to.userId)
            : to.kind === "new_number"
              ? eq(waitingPayments.recipientPhone, to.phone)
              : eq(transactions.destinationAddress, to.address),
          gte(transactions.createdAt, new Date(now.getTime() - REPEAT_WINDOW_MS)),
        ),
      )
      .orderBy(desc(transactions.createdAt))
      .limit(1);
    return same ? { kind: "repeat", sentAt: same.sentAt } : null;
  }
}
