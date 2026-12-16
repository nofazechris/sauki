import { desc, eq, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { transactions, users } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";

export interface HistoryItem {
  readonly id: string;
  readonly direction: "in" | "out";
  readonly assetCode: string;
  readonly amount: string;
  readonly createdAt: Date;
  readonly status: "pending" | "successful" | "failed";
  /** Counterparty: a phone number (internal transfers) or Stellar address (external). */
  readonly counterparty: { readonly kind: "phone"; readonly value: string } | { readonly kind: "address"; readonly value: string } | null;
  readonly transactionHash: string | null;
}

export interface HistoryReader {
  recent(userId: string, limit: number): Promise<HistoryItem[]>;
}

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
      })
      .from(transactions)
      .leftJoin(sender, eq(sender.id, transactions.userId))
      .leftJoin(recipient, eq(recipient.id, transactions.recipientUserId))
      .where(or(eq(transactions.userId, userId), eq(transactions.recipientUserId, userId)))
      .orderBy(desc(transactions.createdAt))
      .limit(limit);

    return rows.map(({ tx, senderPhone, recipientPhone }): HistoryItem => {
      const isDeposit = tx.transactionType === "deposit";
      const incoming = isDeposit || tx.recipientUserId === userId;
      let counterparty: HistoryItem["counterparty"] = null;
      if (isDeposit && tx.sourceAddress) counterparty = { kind: "address", value: tx.sourceAddress };
      else if (incoming && senderPhone) counterparty = { kind: "phone", value: senderPhone };
      else if (tx.transactionType === "send_phone" && recipientPhone) counterparty = { kind: "phone", value: recipientPhone };
      else if (tx.destinationAddress) counterparty = { kind: "address", value: tx.destinationAddress };

      return {
        id: tx.id,
        direction: incoming ? "in" : "out",
        assetCode: tx.assetCode,
        amount: tx.amount,
        createdAt: tx.createdAt,
        status: tx.status,
        counterparty,
        transactionHash: tx.stellarTransactionHash,
      };
    });
  }
}
