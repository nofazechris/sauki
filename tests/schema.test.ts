import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { transactions, users, wallets } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";
import { createTestDb, insertUser } from "./support/db";

describe("database schema (migrations applied to in-process Postgres)", () => {
  let db: AppDatabase;
  let close: () => Promise<void>;
  beforeEach(async () => ({ db, close } = await createTestDb()));
  afterEach(() => close());

  it("enforces one account per phone number", async () => {
    await insertUser(db, "+2348011111111");
    await expect(insertUser(db, "+2348011111111")).rejects.toThrow();
  });

  it("only accepts E.164 phone numbers", async () => {
    await expect(insertUser(db, "08011111111")).rejects.toThrow();
    await expect(insertUser(db, "+234 801 111 1111")).rejects.toThrow();
  });

  it("allows one wallet per user and one user per Stellar address", async () => {
    const a = await insertUser(db, "+2348011111111");
    const b = await insertUser(db, "+2348121239876");
    const pk = Keypair.random().publicKey();
    await db.insert(wallets).values({ userId: a.id, stellarPublicKey: pk, network: "testnet" });
    await expect(
      db.insert(wallets).values({ userId: a.id, stellarPublicKey: Keypair.random().publicKey(), network: "testnet" }),
    ).rejects.toThrow();
    await expect(db.insert(wallets).values({ userId: b.id, stellarPublicKey: pk, network: "testnet" })).rejects.toThrow();
  });

  it("rejects duplicate idempotency keys for the same user", async () => {
    const a = await insertUser(db);
    const row = { userId: a.id, transactionType: "send_phone" as const, assetCode: "XLM", amount: "1", idempotencyKey: "k1" };
    await db.insert(transactions).values(row);
    await expect(db.insert(transactions).values(row)).rejects.toThrow();
  });

  it("requires an issuer for non-native assets and forbids one for XLM", async () => {
    const a = await insertUser(db);
    await expect(
      db.insert(transactions).values({ userId: a.id, transactionType: "deposit", assetCode: "USDC", amount: "1" }),
    ).rejects.toThrow();
    await expect(
      db
        .insert(transactions)
        .values({ userId: a.id, transactionType: "deposit", assetCode: "XLM", assetIssuer: "GABC", amount: "1" }),
    ).rejects.toThrow();
  });

  it("rejects zero or negative amounts", async () => {
    const a = await insertUser(db);
    await expect(
      db.insert(transactions).values({ userId: a.id, transactionType: "deposit", assetCode: "XLM", amount: "0" }),
    ).rejects.toThrow();
  });

  it("new users start without a wallet", async () => {
    const a = await insertUser(db);
    expect(a.accountStatus).toBe("pending_wallet");
    expect(a.stellarPublicKey).toBeNull();
    const [row] = await db.select().from(users);
    expect(row!.failedPinAttempts).toBe(0);
  });
});
