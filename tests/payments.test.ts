import { randomBytes, randomUUID } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AuthService } from "@/server/auth/auth-service";
import { PinService } from "@/server/auth/pin-service";
import { SessionService } from "@/server/auth/sessions";
import { BalanceService } from "@/server/balances/balance-service";
import { transactions, users, wallets } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";
import { DepositMonitor } from "@/server/deposits/deposit-monitor";
import { HistoryService } from "@/server/history/history-service";
import { PaymentService } from "@/server/payments/payment-service";
import type { PaymentRequest } from "@/server/payments/port";
import { DevTestnetSigner } from "@/server/signing/dev-signer";
import { EnvPlatformSigner } from "@/server/signing/platform";
import { UssdEngine } from "@/server/ussd/engine";
import { RegistrationService } from "@/server/users/registration";
import { UserRepository } from "@/server/users/user-repository";
import { WalletProvisioningService } from "@/server/wallets/provisioning";
import { createTestDb } from "./support/db";
import { FakeStellarGateway } from "./support/fake-gateway";

const PIN = "2580";
const A_PHONE = "+2348031234567";
const B_PHONE = "+2348121239876";

describe("payments and deposits", () => {
  let db: AppDatabase;
  let close: () => Promise<void>;
  let gateway: FakeStellarGateway;
  let pins: PinService;
  let payments: PaymentService;
  let deposits: DepositMonitor;
  let history: HistoryService;
  let balances: BalanceService;
  let provisioning: WalletProvisioningService;
  let signer: DevTestnetSigner;
  let platform: Keypair;
  let now: Date;
  let a: { id: string; pk: string };
  let b: { id: string; pk: string };

  async function registerUser(phone: string) {
    const reg = new RegistrationService({ db, pins, users: new UserRepository(db), provisioning, log: () => {} });
    const r = await reg.registerWithPin({ phoneNumber: phone, pin: PIN, pinConfirmation: PIN });
    if (!r.ok || r.wallet.status !== "active") throw new Error("setup: registration failed");
    return { id: r.user.id, pk: r.wallet.publicKey };
  }

  async function proof(userId: string) {
    const r = await pins.verifyUserPin(userId, PIN);
    if (!r.ok) throw new Error("setup: PIN failed");
    return r.proof;
  }

  async function request(over: Partial<PaymentRequest> & Pick<PaymentRequest, "recipient">): Promise<PaymentRequest> {
    return {
      senderUserId: a.id,
      asset: "XLM",
      amount: "1",
      idempotencyKey: randomUUID(),
      pinVerification: await proof(over.senderUserId ?? a.id),
      ...over,
    };
  }

  const xlm = async (pk: string) => (await gateway.getAccount(pk))!.balances.find((x) => x.assetIssuer === null)!.balance;
  const usdc = async (pk: string) =>
    (await gateway.getAccount(pk))!.balances.find((x) => x.assetCode === "USDC")?.balance ?? null;

  beforeEach(async () => {
    ({ db, close } = await createTestDb());
    now = new Date();
    gateway = new FakeStellarGateway();
    platform = Keypair.random();
    gateway.addAccount(platform.publicKey());
    pins = new PinService(db, { minLength: 4, maxLength: 6, maxAttempts: 3, lockoutMinutes: 30 });
    signer = new DevTestnetSigner(db, randomBytes(32), "testnet");
    provisioning = new WalletProvisioningService({
      db,
      gateway,
      walletSigner: signer,
      platformSigner: new EnvPlatformSigner(platform.secret()),
      startingBalanceXlm: "3",
      confirm: (gw, hash) => gw.getTransaction(hash),
    });
    balances = new BalanceService(gateway);
    history = new HistoryService(db);
    payments = new PaymentService({
      db,
      gateway,
      walletSigner: signer,
      platformSigner: new EnvPlatformSigner(platform.secret()),
      balances,
      trustlines: provisioning,
      confirmWaitMs: 0,
      sleep: async () => {},
      clock: () => now,
    });
    deposits = new DepositMonitor({ db, gateway, platformPublicKey: platform.publicKey() });
    a = await registerUser(A_PHONE);
    b = await registerUser(B_PHONE);
    // A receives test funds from an external wallet.
    const external = Keypair.random().publicKey();
    gateway.externalPayment(external, a.pk, "XLM", "20");
    gateway.externalPayment(external, a.pk, "USDC", "50");
  });
  afterEach(() => close());

  describe("sending", () => {
    it("sends XLM to a registered phone number from the sender's own account", async () => {
      const r = await payments.send(await request({ recipient: { kind: "phone", userId: b.id }, amount: "2.5" }));
      expect(r).toMatchObject({ status: "successful", transactionHash: expect.stringMatching(/^[0-9a-f]{64}$/) });
      expect(await xlm(b.pk)).toBe("5.5000000");
      expect(await xlm(a.pk)).toBe("20.5000000"); // 23 - 2.5: the sender pays no fee
      expect(gateway.submitted.at(-1)!.source).toBe(a.pk);
      const [row] = await db.select().from(transactions).where(eq(transactions.transactionType, "send_phone"));
      expect(row).toMatchObject({ status: "successful", recipientUserId: b.id, destinationAddress: b.pk, amount: "2.5000000" });
      expect(row!.confirmedAt).not.toBeNull();
    });

    it("sends USDC identified by code and issuer", async () => {
      const r = await payments.send(await request({ recipient: { kind: "phone", userId: b.id }, asset: "USDC", amount: "12.34" }));
      expect(r.status).toBe("successful");
      expect(await usdc(b.pk)).toBe("12.3400000");
      expect(await usdc(a.pk)).toBe("37.6600000");
      const [row] = await db.select().from(transactions).where(eq(transactions.transactionType, "send_phone"));
      expect(row!.assetIssuer).toBe(gateway.network.usdc.issuer);
    });

    it("charges the network fee to Sauki's funding account, even when the sender has no XLM to spare", async () => {
      const spare = await payments.send(await request({ recipient: { kind: "phone", userId: b.id }, amount: "21.5" }));
      expect(spare.status).toBe("successful"); // every spendable XLM, with nothing kept back for a fee
      const before = Number(await xlm(platform.publicKey()));
      const r = await payments.send(await request({ recipient: { kind: "phone", userId: b.id }, asset: "USDC", amount: "10" }));
      expect(r.status).toBe("successful");
      expect(await xlm(a.pk)).toBe("1.5000000");
      expect(before - Number(await xlm(platform.publicKey()))).toBeCloseTo(0.00002, 7);
    });

    it("moves nothing and blames the service, not the sender, when the funding account cannot pay the fee", async () => {
      gateway.addAccount(platform.publicKey(), "0");
      expect(await payments.send(await request({ recipient: { kind: "phone", userId: b.id }, asset: "USDC", amount: "10" }))).toEqual({
        status: "failed",
        reason: "network_unavailable",
      });
      expect(await usdc(a.pk)).toBe("50.0000000");
    });

    it("sends to an external Stellar address", async () => {
      const ext = Keypair.random().publicKey();
      gateway.addAccount(ext, "100");
      const r = await payments.send(await request({ recipient: { kind: "address", address: ext }, amount: "1" }));
      expect(r.status).toBe("successful");
      expect(await xlm(ext)).toBe("101.0000000");
      const [row] = await db.select().from(transactions).where(eq(transactions.transactionType, "send_external"));
      expect(row!.recipientUserId).toBeNull();
    });

    it("links an address payment to the registered user who owns that address", async () => {
      await payments.send(await request({ recipient: { kind: "address", address: b.pk }, amount: "1" }));
      const [row] = await db.select().from(transactions).where(eq(transactions.transactionType, "send_external"));
      expect(row!.recipientUserId).toBe(b.id);
      expect((await history.recent(b.id, 5))[0]).toMatchObject({ direction: "in", assetCode: "XLM" });
    });

    it("never pays twice for the same idempotency key, even in parallel", async () => {
      const key = randomUUID();
      const p1 = await request({ recipient: { kind: "phone", userId: b.id }, idempotencyKey: key });
      const p2 = { ...p1, pinVerification: await proof(a.id) };
      const [r1, r2] = await Promise.all([payments.send(p1), payments.send(p2)]);
      expect([r1.status, r2.status].sort()).toEqual(["duplicate", "successful"]);
      const again = await payments.send({ ...p1, pinVerification: await proof(a.id) });
      expect(again).toMatchObject({ status: "duplicate", transactionHash: expect.any(String) });
      expect(gateway.submitted.filter((t) => t.source === a.pk)).toHaveLength(1);
      expect(await xlm(b.pk)).toBe("4.0000000");
    });

    it("rejects insufficient balances server-side without signing anything", async () => {
      const before = gateway.submitted.length;
      expect(await payments.send(await request({ recipient: { kind: "phone", userId: b.id }, asset: "USDC", amount: "50.0000001" }))).toEqual({
        status: "failed",
        reason: "insufficient_balance",
      });
      // 23 XLM total, 1.5 reserved: 21.5 spendable.
      expect(await payments.send(await request({ recipient: { kind: "phone", userId: b.id }, amount: "21.5000001" }))).toEqual({
        status: "failed",
        reason: "insufficient_balance",
      });
      expect(await payments.send(await request({ recipient: { kind: "phone", userId: b.id }, amount: "30" }))).toEqual({
        status: "failed",
        reason: "insufficient_balance",
      });
      expect(gateway.submitted.length).toBe(before);
      const failed = await db.select().from(transactions).where(eq(transactions.status, "failed"));
      expect(failed).toHaveLength(3);
    });

    it("explains missing trustlines and accounts on external addresses", async () => {
      const noTrust = Keypair.random().publicKey();
      gateway.addAccount(noTrust, "10");
      expect(
        await payments.send(await request({ recipient: { kind: "address", address: noTrust }, asset: "USDC", amount: "1" })),
      ).toEqual({ status: "failed", reason: "recipient_no_trustline" });
      expect(
        await payments.send(await request({ recipient: { kind: "address", address: Keypair.random().publicKey() }, amount: "1" })),
      ).toEqual({ status: "failed", reason: "recipient_not_found" });
    });

    it("adds a missing USDC trustline for registered recipients before paying them", async () => {
      // A registered user whose account exists without a trustline.
      const [u] = await db.insert(users).values({ phoneNumber: "+2347061234567", countryCode: "NG", pinHash: (await db.select().from(users))[0]!.pinHash }).returning();
      const pk = await signer.createKey();
      gateway.addAccount(pk, "3");
      await db.insert(wallets).values({ userId: u!.id, stellarPublicKey: pk, network: "testnet", provisioningStatus: "active" });

      const r = await payments.send(await request({ recipient: { kind: "phone", userId: u!.id }, asset: "USDC", amount: "5" }));
      expect(r.status).toBe("successful");
      expect(await usdc(pk)).toBe("5.0000000");
    });

    it("refuses to sign without a genuine, unused PIN proof", async () => {
      const req = await request({ recipient: { kind: "phone", userId: b.id } });
      await payments.send(req);
      const reused = await payments.send({ ...req, idempotencyKey: randomUUID() });
      expect(reused).toEqual({ status: "failed", reason: "rejected" });
      const forged = await payments.send({
        ...req,
        idempotencyKey: randomUUID(),
        pinVerification: { userId: a.id, verifiedAtMs: Date.now() } as unknown as PaymentRequest["pinVerification"],
      });
      expect(forged).toEqual({ status: "failed", reason: "rejected" });
      expect(gateway.submitted.filter((t) => t.source === a.pk)).toHaveLength(1);
    });

    it("fails cleanly when Stellar is unreachable before submission", async () => {
      gateway.nextMode = "network_down";
      expect(await payments.send(await request({ recipient: { kind: "phone", userId: b.id } }))).toEqual({
        status: "failed",
        reason: "network_unavailable",
      });
    });

    it("reports a timed-out submission as pending, then settles it from the chain", async () => {
      gateway.nextMode = "timeout_applied";
      const r = await payments.send(await request({ recipient: { kind: "phone", userId: b.id } }));
      expect(r.status).toBe("pending");
      const [row] = await db.select().from(transactions).where(eq(transactions.transactionType, "send_phone"));
      expect(row!.status).toBe("pending");
      expect(row!.stellarTransactionHash).toBe(r.status === "pending" ? r.transactionHash : null);

      expect(await payments.reconcilePending()).toBe(1);
      const [settled] = await db.select().from(transactions).where(eq(transactions.id, row!.id));
      expect(settled!.status).toBe("successful");
    });

    it("marks a never-included transaction failed only after its time bound", async () => {
      gateway.nextMode = "timeout_not_applied";
      await payments.send(await request({ recipient: { kind: "phone", userId: b.id } }));
      expect(await payments.reconcilePending()).toBe(0); // still could be included
      now = new Date(now.getTime() + 5 * 60_000);
      expect(await payments.reconcilePending()).toBe(1);
      const [row] = await db.select().from(transactions).where(eq(transactions.transactionType, "send_phone"));
      expect(row).toMatchObject({ status: "failed", failureReason: "expired" });
      expect(await xlm(b.pk)).toBe("3.0000000");
    });
  });

  describe("closed-beta limits", () => {
    const limits = { USDC: { perPayment: "20", daily: "30" }, XLM: { perPayment: null, daily: null } };
    const limited = () =>
      new PaymentService({
        db,
        gateway,
        walletSigner: signer,
        platformSigner: new EnvPlatformSigner(platform.secret()),
        balances,
        trustlines: provisioning,
        limits,
        confirmWaitMs: 0,
        sleep: async () => {},
        clock: () => now,
      });
    const usdcTo = async (amount: string) => request({ recipient: { kind: "phone", userId: b.id }, asset: "USDC", amount });

    it("refuses a payment above the per-payment limit before anything is signed", async () => {
      const before = gateway.submitted.length;
      expect(await limited().send(await usdcTo("20.0000001"))).toEqual({ status: "failed", reason: "limit_exceeded" });
      expect(gateway.submitted.length).toBe(before);
      const [row] = await db.select().from(transactions).where(eq(transactions.transactionType, "send_phone"));
      expect(row).toMatchObject({ status: "failed", failureReason: "limit_exceeded" });
    });

    it("enforces a rolling 24-hour total per asset, ignoring failed payments", async () => {
      const svc = limited();
      expect((await svc.send(await usdcTo("20"))).status).toBe("successful");
      expect((await svc.send(await usdcTo("25"))).status).toBe("failed"); // per-payment limit; not counted
      expect((await svc.send(await usdcTo("10"))).status).toBe("successful"); // exactly 30 is allowed
      expect(await svc.send(await usdcTo("0.01"))).toEqual({ status: "failed", reason: "limit_exceeded" });
      // XLM has its own (here unlimited) allowance.
      expect((await svc.send(await request({ recipient: { kind: "phone", userId: b.id }, amount: "5" }))).status).toBe("successful");
      // A day later the allowance is back.
      now = new Date(now.getTime() + 25 * 60 * 60 * 1000);
      expect((await svc.send(await usdcTo("15"))).status).toBe("successful");
      expect(await usdc(b.pk)).toBe("45.0000000");
    });

    it("never lets parallel payments slip past the daily limit", async () => {
      const svc = limited();
      const results = await Promise.all([svc.send(await usdcTo("20")), svc.send(await usdcTo("20"))]);
      expect(results.filter((r) => r.status === "successful").length).toBeLessThanOrEqual(1);
      expect(Number((await usdc(b.pk)) ?? "0")).toBeLessThanOrEqual(30);
    });
  });

  describe("deposit monitor", () => {
    it("records external deposits once, and not the platform's account funding", async () => {
      expect(await deposits.syncUser(a.id)).toBe(2);
      expect(await deposits.syncUser(a.id)).toBe(0);
      const rows = await db.select().from(transactions).where(eq(transactions.transactionType, "deposit"));
      expect(rows.map((r) => `${r.assetCode} ${r.amount}`).sort()).toEqual(["USDC 50.0000000", "XLM 20.0000000"]);
      expect(rows.every((r) => r.status === "successful" && r.userId === a.id && r.stellarOperationId)).toBe(true);
    });

    it("does not double-count transfers between registered users", async () => {
      await payments.send(await request({ recipient: { kind: "phone", userId: b.id }, amount: "1" }));
      expect(await deposits.syncUser(b.id)).toBe(0);
      const bHistory = await history.recent(b.id, 10);
      expect(bHistory).toHaveLength(1);
      expect(bHistory[0]).toMatchObject({ direction: "in", counterparty: { kind: "phone", value: A_PHONE } });
    });

    it("ignores look-alike assets from other issuers", async () => {
      gateway.payments.push({
        operationId: "fake-usdc",
        pagingToken: "999999",
        kind: "payment",
        from: Keypair.random().publicKey(),
        to: a.pk,
        assetCode: "USDC",
        assetIssuer: Keypair.random().publicKey(),
        amount: "1000000",
        transactionHash: "b".repeat(64),
        createdAt: new Date(),
      });
      await deposits.syncUser(a.id);
      const rows = await db.select().from(transactions).where(eq(transactions.stellarOperationId, "fake-usdc"));
      expect(rows).toHaveLength(0);
    });

    it("shows deposits and transfers in each user's history", async () => {
      await deposits.syncAll();
      await payments.send(await request({ recipient: { kind: "phone", userId: b.id }, asset: "USDC", amount: "10" }));
      const aHistory = await history.recent(a.id, 10);
      expect(aHistory.map((h) => `${h.direction} ${h.assetCode} ${h.amount}`)).toEqual(
        expect.arrayContaining(["out USDC 10.0000000", "in USDC 50.0000000", "in XLM 20.0000000"]),
      );
    });
  });

  it("completes the demo story through USSD: A sends USDC to B by phone number", async () => {
    const sessions = new SessionService(db, 180);
    const usersRepo = new UserRepository(db);
    const engine = new UssdEngine({
      sessions,
      auth: new AuthService(db, usersRepo, pins, sessions),
      registration: new RegistrationService({ db, pins, users: usersRepo, provisioning, log: () => {} }),
      pins,
      users: usersRepo,
      balances,
      history,
      payments,
      deposits,
      pinPolicy: { minLength: 4, maxLength: 6 },
      network: "testnet",
      log: () => {},
    });
    let n = 0;
    const dial = (phone: string) => {
      const id = `s-${++n}`;
      return (input: string) => engine.handle({ provider: "simulator", sessionId: id, phoneNumber: phone, input });
    };

    const sa = dial(A_PHONE);
    for (const i of ["", "2", PIN, "2", "1", B_PHONE, "1", "1", "10", "1"]) await sa(i);
    const done = await sa(PIN);
    expect(done.type).toBe("END");
    expect(done.message).toMatch(/^Payment successful\.\n10\.00 USDC to \+234 \*\*\* \*\*\* 9876\nRef: [0-9a-f]{64}$/);

    const sb = dial(B_PHONE);
    for (const i of ["", "2", PIN]) await sb(i);
    expect((await sb("1")).message).toContain("USDC: 10.00");
    await sb("0");
    expect((await sb("4")).message).toContain("1. +10.00 USDC OK");
  });
});
