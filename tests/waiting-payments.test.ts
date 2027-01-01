import { randomBytes } from "node:crypto";
import { Account, Asset, Claimant, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AuthService } from "@/server/auth/auth-service";
import { PinService } from "@/server/auth/pin-service";
import { SessionService } from "@/server/auth/sessions";
import { BalanceService } from "@/server/balances/balance-service";
import { transactions, users, waitingPayments, wallets } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";
import { DepositMonitor } from "@/server/deposits/deposit-monitor";
import { HistoryService } from "@/server/history/history-service";
import { PaymentService } from "@/server/payments/payment-service";
import { WaitingPayments } from "@/server/payments/waiting-payments";
import { issueSigningAuthorization } from "@/server/signing/authorization";
import { DevTestnetSigner } from "@/server/signing/dev-signer";
import { EnvPlatformSigner } from "@/server/signing/platform";
import { UssdEngine } from "@/server/ussd/engine";
import { USSD_MAX_CHARS } from "@/server/ussd/text";
import { RegistrationService } from "@/server/users/registration";
import { UserRepository } from "@/server/users/user-repository";
import { WalletProvisioningService } from "@/server/wallets/provisioning";
import { createTestDb } from "./support/db";
import { FakeStellarGateway } from "./support/fake-gateway";

const PIN = "2580";
const A = "+2348031234567";
const NEW = "+2348121239876";
const DAY = 24 * 60 * 60 * 1000;

/** Everything here goes through the USSD menus, as a caller would. */
describe("sending to a number that is not on Sauki yet", () => {
  let db: AppDatabase;
  let close: () => Promise<void>;
  let gateway: FakeStellarGateway;
  let engine: UssdEngine;
  let waiting: WaitingPayments;
  let payments: PaymentService;
  let signer: DevTestnetSigner;
  let platform: Keypair;
  let now: Date;
  let seq = 0;
  /** Follow-up work registration leaves running, so tests can wait for it. */
  let background: Promise<unknown>[] = [];
  const screens: string[] = [];

  beforeEach(async () => {
    ({ db, close } = await createTestDb());
    now = new Date();
    background = [];
    const clock = () => now;
    gateway = new FakeStellarGateway();
    gateway.clock = clock;
    platform = Keypair.random();
    gateway.addAccount(platform.publicKey());
    const platformSigner = new EnvPlatformSigner(platform.secret());
    signer = new DevTestnetSigner(db, randomBytes(32), "testnet");
    const pins = new PinService(db, { minLength: 4, maxLength: 6, maxAttempts: 3, lockoutMinutes: 30 }, clock);
    const sessions = new SessionService(db, 180, clock);
    const usersRepo = new UserRepository(db);
    const balances = new BalanceService(gateway);
    const provisioning = new WalletProvisioningService({
      db,
      gateway,
      walletSigner: signer,
      platformSigner,
      startingBalanceXlm: "3",
      confirm: (gw, hash) => gw.getTransaction(hash),
    });
    waiting = new WaitingPayments({ db, gateway, walletSigner: signer, platformSigner, clock });
    payments = new PaymentService({
      db,
      gateway,
      walletSigner: signer,
      platformSigner,
      balances,
      trustlines: provisioning,
      waiting,
      confirmWaitMs: 0,
      sleep: async () => {},
      clock,
    });
    engine = new UssdEngine({
      sessions,
      auth: new AuthService(db, usersRepo, pins, sessions),
      registration: new RegistrationService({
        db,
        pins,
        users: usersRepo,
        provisioning,
        onWalletReady: (id) => waiting.claimFor(id),
        keepAlive: (work) => void background.push(work),
        log: () => {},
      }),
      pins,
      users: usersRepo,
      balances,
      history: new HistoryService(db),
      payments,
      waiting,
      deposits: new DepositMonitor({ db, gateway, platformPublicKey: platform.publicKey() }),
      pinPolicy: { minLength: 4, maxLength: 6 },
      network: "testnet",
      log: () => {},
      clock,
    });
    await join(A);
    gateway.externalPayment(Keypair.random().publicKey(), await address(A), "USDC", "50");
  });
  afterEach(async () => {
    expect(screens.filter((s) => s.length > USSD_MAX_CHARS)).toEqual([]);
    await close();
  });

  /** One dial: every reply in order, returning the last screen. */
  async function dial(phone: string, ...replies: string[]) {
    const sessionId = `w-${++seq}`;
    let last = { type: "", message: "" };
    for (const input of ["", ...replies]) {
      last = await engine.handle({ provider: "simulator", sessionId, phoneNumber: phone, input });
      screens.push(last.message);
    }
    return last.message;
  }
  async function join(phone: string) {
    const text = await dial(phone, "1", "1", PIN, PIN);
    await Promise.all(background);
    return text;
  }
  const send = (amount: string, to = NEW) => dial(A, "2", PIN, "2", "1", to, "1", "1", amount, "1", PIN);
  const balance = (phone: string) => dial(phone, "2", PIN, "1");
  const history = (phone: string) => dial(phone, "2", PIN, "4");
  async function address(phone: string) {
    const [w] = await db.select({ pk: wallets.stellarPublicKey }).from(wallets).innerJoin(users, eq(users.id, wallets.userId)).where(eq(users.phoneNumber, phone));
    return w!.pk;
  }

  it("says the number is new before anything is sent", async () => {
    expect(await dial(A, "2", PIN, "2", "1", NEW)).toBe(
      "+234 *** *** 9876 is not on Sauki yet.\nYour money waits 7 days for them to join, then comes back to you.\n1. Continue\n2. Cancel",
    );
    expect(await dial(A, "2", PIN, "2", "1", NEW, "2")).toContain("Enter the recipient's phone number");
  });

  it("is for Nigerian numbers only: other countries are refused and nothing is set aside", async () => {
    for (const foreign of ["+233241234567", "+254712345678", "+447911123456", "00233241234567"]) {
      expect(await dial(A, "2", PIN, "2", "1", foreign)).toContain("Numbers from that country are not supported.");
    }
    expect(gateway.claimables.size).toBe(0);
    expect(await db.select().from(waitingPayments)).toEqual([]);
    expect(await balance(A)).toContain("USDC: 50.00");
  });

  it("holds the money on Stellar, then delivers it when the owner joins", async () => {
    expect(await send("10")).toMatch(
      /^Sent\. The money is waiting\.\n10\.00 USDC to \+234 \*\*\* \*\*\* 9876\nAsk them to join within 7 days\.\nRef: [0-9a-f]{64}$/,
    );
    expect(gateway.claimables.size).toBe(1);
    expect(await balance(A)).toContain("USDC: 40.00");
    expect(await history(A)).toContain("1. -10.00 USDC Waiting");

    expect(await dial(NEW)).toBe("Welcome to Sauki\n10.00 USDC waiting for you!\n1. Create account\n2. Login\n3. Help");
    expect(await join(NEW)).toContain("10.00 USDC on the way");

    expect(gateway.claimables.size).toBe(0);
    expect(await balance(NEW)).toContain("USDC: 10.00");
    expect(await balance(NEW)).not.toContain("on the way");
    expect(await dial(NEW, "2", PIN, "4", "1")).toMatch(/^Received 10\.00 USDC\nFrom \+234 \*\*\* \*\*\* 4567\n/);
    expect(await history(A)).toContain("1. -10.00 USDC OK");
    expect(await dial(NEW)).toBe("Welcome to Sauki\n1. Create account\n2. Login\n3. Help");
  });

  it("gives the new user the very address the money was set aside for", async () => {
    await send("10");
    const [tx] = await db.select().from(transactions).where(eq(transactions.transactionType, "send_phone"));
    await join(NEW);
    expect(await address(NEW)).toBe(tx!.destinationAddress);
  });

  it("costs the sender no XLM: the reserve and fees are Sauki's", async () => {
    const before = (await gateway.getAccount(await address(A)))!.balances.find((b) => b.assetIssuer === null)!.balance;
    await send("10");
    const after = (await gateway.getAccount(await address(A)))!.balances.find((b) => b.assetIssuer === null)!.balance;
    expect(after).toBe(before);
  });

  it("returns the money to the sender when nobody joins in time, and never before", async () => {
    await send("10");
    now = new Date(now.getTime() + 6.9 * DAY);
    expect(await waiting.settleDue()).toBe(0);
    expect(gateway.claimables.size).toBe(1);

    now = new Date(now.getTime() + 0.2 * DAY);
    expect(await waiting.settleDue()).toBe(1);
    expect(await balance(A)).toContain("USDC: 50.00");
    expect(await dial(A, "2", PIN, "4", "1")).toContain("Status: Returned to you");
    expect(await waiting.settleDue()).toBe(0);
    // Joining afterwards works, with nothing promised.
    expect(await dial(NEW)).not.toContain("waiting");
    await join(NEW);
    expect(await balance(NEW)).toContain("USDC: 0.00");
  });

  it("collects several payments, from the balance screen if the first try failed", async () => {
    await send("10");
    await send("4", NEW);
    expect(await dial(NEW)).toContain("2 payments waiting for you!");
    const submit = gateway.submitTransaction.bind(gateway);
    // Stellar goes quiet right after the account is opened.
    let calls = 0;
    gateway.submitTransaction = async (tx) => {
      if (++calls > 1) gateway.nextMode = "reject";
      return submit(tx);
    };
    await join(NEW);
    expect(gateway.claimables.size).toBe(2);
    gateway.submitTransaction = submit;
    expect(await balance(NEW)).toContain("USDC: 14.00");
  });

  it("looks up a claim that got no answer instead of repeating it", async () => {
    await send("10");
    const submit = gateway.submitTransaction.bind(gateway);
    let calls = 0;
    gateway.submitTransaction = async (tx) => {
      if (++calls === 2) gateway.nextMode = "timeout_applied";
      return submit(tx);
    };
    await join(NEW);
    const [open] = await db.select().from(waitingPayments);
    expect(open).toMatchObject({ status: "waiting", settleAs: "claimed", settleHash: expect.any(String) });
    expect(await waiting.settleDue()).toBe(1);
    expect(calls).toBe(2);
    expect(await balance(NEW)).toContain("USDC: 10.00");
    expect(await history(A)).toContain("USDC OK");
  });

  it("tries again when a claim never reached the ledger", async () => {
    await send("10");
    const submit = gateway.submitTransaction.bind(gateway);
    let calls = 0;
    gateway.submitTransaction = async (tx) => {
      if (++calls === 2) gateway.nextMode = "timeout_not_applied";
      return submit(tx);
    };
    await join(NEW);
    expect(await waiting.settleDue()).toBe(0); // it could still be included
    expect(await balance(NEW)).toContain("USDC: 0.00\nXLM: 1.50\n(1.50 XLM held as network reserve)\n10.00 USDC on the way: check again soon.");
    expect(await history(NEW)).toBe("10.00 USDC on the way: check again soon.\n0. Back");
    now = new Date(now.getTime() + 5 * 60_000);
    expect(await waiting.settleDue()).toBe(1);
    expect(await balance(NEW)).toContain("USDC: 10.00");
  });

  it("claims only once when two requests arrive together", async () => {
    await send("10");
    background = [];
    await dial(NEW, "1", "1", PIN, PIN);
    const [owner] = await db.select().from(users).where(eq(users.phoneNumber, NEW));
    await Promise.all([...background, waiting.claimFor(owner!.id), waiting.settleDue()]);
    await waiting.settleDue();
    expect(await balance(NEW)).toContain("USDC: 10.00");
    const [row] = await db.select().from(waitingPayments);
    expect(row!.status).toBe("claimed");
  });

  it("does not offer or deliver a payment that failed", async () => {
    const submit = gateway.submitTransaction.bind(gateway);
    gateway.submitTransaction = async (tx) => {
      gateway.nextMode = "reject";
      return submit(tx);
    };
    expect(await send("10")).toContain("No money was moved.");
    gateway.submitTransaction = submit;
    expect(await dial(NEW)).not.toContain("waiting");
    await join(NEW);
    expect(await balance(NEW)).toContain("USDC: 0.00");
    expect(await balance(A)).toContain("USDC: 50.00");
  });

  it("stops if the person joins between the summary and the PIN", async () => {
    const sessionId = "late";
    const step = (input: string) => engine.handle({ provider: "simulator", sessionId, phoneNumber: A, input });
    for (const i of ["", "2", PIN, "2", "1", NEW, "1", "1", "10", "1"]) await step(i);
    await join(NEW);
    expect((await step(PIN)).message).toBe("They have just joined Sauki. No money was moved. Please send again.");
    expect(gateway.claimables.size).toBe(0);
  });

  it("allows three waiting payments per sender", async () => {
    for (const n of ["1", "2", "3"]) expect(await send(n)).toContain("The money is waiting.");
    expect(await send("4")).toContain("You already have 3 payments waiting");
    expect(await balance(A)).toContain("USDC: 44.00");
  });

  it("asks before sending the same amount to the same new number again", async () => {
    await send("10");
    expect(await dial(A, "2", PIN, "2", "1", NEW, "1", "1", "10")).toContain("Send it again?");
  });

  describe("what the keys will sign", () => {
    const build = (source: string, ops: Parameters<TransactionBuilder["addOperation"]>[0][]) => {
      const b = new TransactionBuilder(new Account(source, "1"), { fee: "100", networkPassphrase: Networks.TESTNET });
      ops.forEach((o) => b.addOperation(o));
      return b.setTimeout(60).build();
    };

    it("a claim approval cannot send money", async () => {
      const pk = await address(A);
      const [u] = await db.select().from(users).where(eq(users.phoneNumber, A));
      const tx = build(pk, [Operation.payment({ destination: platform.publicKey(), asset: Asset.native(), amount: "1" })]);
      const auth = issueSigningAuthorization({ purpose: "claim", publicKey: pk, userId: u!.id, transaction: tx });
      await expect(signer.sign(tx, auth)).rejects.toMatchObject({ code: "policy_violation" });
    });

    it("money can only be put aside with a PIN, and only if the sender can take it back", async () => {
      const pk = await address(A);
      const stranger = Keypair.random().publicKey();
      const always = Claimant.predicateUnconditional();
      const held = (claimants: Claimant[]) =>
        build(pk, [
          Operation.beginSponsoringFutureReserves({ sponsoredId: pk, source: platform.publicKey() }),
          Operation.createClaimableBalance({ asset: Asset.native(), amount: "1", claimants }),
          Operation.endSponsoringFutureReserves({}),
        ]);
      const noPin = { purpose: "hold", publicKey: pk, userId: "x", transaction: held([new Claimant(pk, always)]), pinVerification: {} } as unknown;
      expect(() => issueSigningAuthorization(noPin as Parameters<typeof issueSigningAuthorization>[0])).toThrow("Payment signing refused");
      const platformSigner = new EnvPlatformSigner(platform.secret());
      const lost = held([new Claimant(stranger, always), new Claimant(Keypair.random().publicKey(), always)]);
      await expect(platformSigner.sign(lost)).rejects.toMatchObject({ code: "policy_violation" });
    });

    it("the funding account lends a reserve for nothing else", async () => {
      const pk = await address(A);
      const tx = build(pk, [
        Operation.beginSponsoringFutureReserves({ sponsoredId: pk, source: platform.publicKey() }),
        Operation.changeTrust({ asset: new Asset("SPAM", platform.publicKey()) }),
        Operation.endSponsoringFutureReserves({}),
      ]);
      await expect(new EnvPlatformSigner(platform.secret()).sign(tx)).rejects.toMatchObject({ code: "policy_violation" });
    });
  });
});
