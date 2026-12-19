import { randomBytes } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auditEvents, users, wallets } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";
import { DevTestnetSigner } from "@/server/signing/dev-signer";
import { EnvPlatformSigner } from "@/server/signing/platform";
import { USDC_ISSUERS } from "@/server/stellar/network";
import { WalletProvisioningService } from "@/server/wallets/provisioning";
import { createTestDb, insertUser } from "./support/db";
import { FakeStellarGateway } from "./support/fake-gateway";

describe("WalletProvisioningService", () => {
  let db: AppDatabase;
  let close: () => Promise<void>;
  let gateway: FakeStellarGateway;
  let service: WalletProvisioningService;
  const platformKp = Keypair.random();

  beforeEach(async () => {
    ({ db, close } = await createTestDb());
    gateway = new FakeStellarGateway();
    gateway.addAccount(platformKp.publicKey());
    service = new WalletProvisioningService({
      db,
      gateway,
      walletSigner: new DevTestnetSigner(db, randomBytes(32), "testnet"),
      platformSigner: new EnvPlatformSigner(platformKp.secret()),
      startingBalanceXlm: "3",
      sleep: () => new Promise((r) => setTimeout(r, Math.random() * 20)),
      // Unit tests do not wait for real ledgers.
      confirm: async (gw, hash) => {
        const r = await gw.getTransaction(hash);
        return r;
      },
    });
  });
  afterEach(() => close());

  it("creates an individual account with a USDC trustline in one transaction", async () => {
    const user = await insertUser(db);
    const result = await service.provisionWallet(user.id);

    expect(result.status).toBe("active");
    const pk = result.wallet.stellarPublicKey;
    expect(pk).not.toBe(platformKp.publicKey());
    expect(gateway.submitted).toHaveLength(1);
    expect(gateway.submitted[0]!.operations.map((o) => o.type)).toEqual(["createAccount", "changeTrust"]);

    const onChain = await gateway.getAccount(pk);
    expect(onChain?.balances).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ assetCode: "XLM", balance: "3.0000000" }),
        expect.objectContaining({ assetCode: "USDC", assetIssuer: USDC_ISSUERS.testnet }),
      ]),
    );

    const [u] = await db.select().from(users).where(eq(users.id, user.id));
    expect(u!.stellarPublicKey).toBe(pk);
    expect(u!.accountStatus).toBe("active");
  });

  it("gives every user a different account", async () => {
    const a = await service.provisionWallet((await insertUser(db, "+2348011111111")).id);
    const b = await service.provisionWallet((await insertUser(db, "+2348121239876")).id);
    expect(a.wallet.stellarPublicKey).not.toBe(b.wallet.stellarPublicKey);
  });

  it("is idempotent: a second call does not submit again", async () => {
    const user = await insertUser(db);
    await service.provisionWallet(user.id);
    const again = await service.provisionWallet(user.id);
    expect(again.status).toBe("active");
    expect(gateway.submitted).toHaveLength(1);
  });

  it("marks the wallet failed when Stellar rejects the transaction, then recovers on retry", async () => {
    const user = await insertUser(db);
    gateway.nextMode = "reject";
    const failed = await service.provisionWallet(user.id);
    expect(failed).toMatchObject({ status: "failed", reason: "insufficient_reserve" });
    const [u] = await db.select().from(users).where(eq(users.id, user.id));
    expect(u!.accountStatus).toBe("pending_wallet");

    const retried = await service.provisionWallet(user.id);
    expect(retried.status).toBe("active");
    expect(retried.wallet.stellarPublicKey).toBe(failed.wallet.stellarPublicKey);
  });

  it("confirms by hash when submission times out but the transaction was applied", async () => {
    const user = await insertUser(db);
    gateway.nextMode = "timeout_applied";
    const result = await service.provisionWallet(user.id);
    expect(result.status).toBe("active");
  });

  it("stays pending (not successful) when a timed-out transaction cannot be confirmed", async () => {
    const user = await insertUser(db);
    gateway.nextMode = "timeout_not_applied";
    const result = await service.provisionWallet(user.id);
    expect(result.status).toBe("pending");
    const [w] = await db.select().from(wallets).where(eq(wallets.userId, user.id));
    expect(w!.provisioningStatus).toBe("pending");
    expect(w!.lastError).toBe("submission_unconfirmed");
  });

  it("only adds the trustline when the account already exists without one", async () => {
    const user = await insertUser(db);
    gateway.nextMode = "timeout_not_applied";
    const first = await service.provisionWallet(user.id);
    gateway.addAccount(first.wallet.stellarPublicKey, "3.0000000"); // e.g. funded externally meanwhile

    const second = await service.provisionWallet(user.id);
    expect(second.status).toBe("active");
    expect(gateway.submitted.at(-1)!.operations.map((o) => o.type)).toEqual(["changeTrust"]);
  });

  it("gives everyone a wallet when several people sign up at the same moment", async () => {
    const people = [];
    for (const n of [1, 2, 3]) people.push(await insertUser(db, `+234803123456${n}`));
    // Hold the first three submissions until all are built on the same sequence number.
    const submit = gateway.submitTransaction.bind(gateway);
    let waiting = 0;
    let release!: () => void;
    const allBuilt = new Promise<void>((r) => (release = r));
    gateway.submitTransaction = async (tx) => {
      if (++waiting === people.length) release();
      await allBuilt;
      return submit(tx);
    };

    const results = await Promise.all(people.map((p) => service.provisionWallet(p.id)));
    expect(results.map((r) => r.status)).toEqual(["active", "active", "active"]);
    expect(new Set(results.map((r) => r.wallet.stellarPublicKey)).size).toBe(3);
    expect(gateway.submitted.length).toBeGreaterThan(3); // the collision really happened
  });

  it("retries quickly when Horizon holds a colliding sign-up instead of rejecting it", async () => {
    const people = await Promise.all(["+2348030000021", "+2348030000022", "+2348030000023"].map((p) => insertUser(db, p)));
    const submit = gateway.submitTransaction.bind(gateway);
    gateway.submitTransaction = async (tx) => {
      await new Promise((r) => setTimeout(r, 10));
      const result = await submit(tx);
      if (result.status !== "failed") return result;
      // Real Horizon: no answer for about 30 s, then 504 (outcome unknown).
      await new Promise((r) => setTimeout(r, 30_000).unref());
      return { status: "pending", hash: result.hash };
    };
    const impatient = new WalletProvisioningService({
      db,
      gateway,
      walletSigner: new DevTestnetSigner(db, randomBytes(32), "testnet"),
      platformSigner: new EnvPlatformSigner(platformKp.secret()),
      startingBalanceXlm: "3",
      sleep: () => new Promise((r) => setTimeout(r, Math.random() * 20)),
      overtakenCheckMs: 15,
    });

    const results = await Promise.all(people.map((u) => impatient.provisionWallet(u.id)));
    expect(results.map((r) => r.status)).toEqual(["active", "active", "active"]);
    expect(new Set(results.map((r) => r.wallet.stellarPublicKey)).size).toBe(3);
  });

  it("writes audit events without secrets", async () => {
    const user = await insertUser(db);
    await service.provisionWallet(user.id);
    const events = await db.select().from(auditEvents);
    expect(events.map((e) => e.eventType)).toEqual(["wallet.provisioning_started", "wallet.provisioned"]);
    expect(JSON.stringify(events)).not.toMatch(/S[A-Z2-7]{55}/);
    expect(JSON.stringify(events)).not.toContain(platformKp.secret());
  });
});
