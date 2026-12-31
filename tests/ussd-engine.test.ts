import { randomBytes } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { AuthService } from "@/server/auth/auth-service";
import { PinService } from "@/server/auth/pin-service";
import { SessionService } from "@/server/auth/sessions";
import { BalanceService } from "@/server/balances/balance-service";
import { transactions, users, ussdSessions, wallets } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";
import { HistoryService } from "@/server/history/history-service";
import { PaymentsNotEnabled, type PaymentOutcome, type PaymentRequest, type PaymentsPort } from "@/server/payments/port";
import { DevTestnetSigner } from "@/server/signing/dev-signer";
import { EnvPlatformSigner } from "@/server/signing/platform";
import { formUrlEncodedAdapter, latestInput } from "@/server/ussd/adapters";
import { UssdEngine } from "@/server/ussd/engine";
import { NOT_REGISTERED } from "@/server/ussd/flows/send";
import { USSD_MAX_CHARS } from "@/server/ussd/text";
import type { StellarNetwork } from "@/server/stellar/network";
import type { UssdResponse } from "@/server/ussd/types";
import { RegistrationService } from "@/server/users/registration";
import { UserRepository } from "@/server/users/user-repository";
import { WalletProvisioningService } from "@/server/wallets/provisioning";
import { createTestDb } from "./support/db";
import { FakeStellarGateway } from "./support/fake-gateway";

const A = "+2348031234567";
const B = "+2348021234567";
const PIN = "2580";

/** Every screen any test renders, checked against USSD limits at the end. */
const allScreens: UssdResponse[] = [];

class SpyPayments implements PaymentsPort {
  requests: PaymentRequest[] = [];
  outcome: PaymentOutcome = { status: "unavailable" };
  async send(r: PaymentRequest) {
    this.requests.push(r);
    return this.outcome;
  }
}

describe("USSD engine", () => {
  let db: AppDatabase;
  let close: () => Promise<void>;
  let gateway: FakeStellarGateway;
  let engine: UssdEngine;
  let payments: SpyPayments;
  let now: Date;
  let seq = 0;
  /** Closed-beta invite list for the engine; null means open registration. */
  let invited: Set<string> | null = null;
  let network: StellarNetwork = "testnet";

  beforeEach(async () => {
    ({ db, close } = await createTestDb());
    now = new Date();
    const clock = () => now;
    gateway = new FakeStellarGateway();
    const platform = Keypair.random();
    gateway.addAccount(platform.publicKey());
    const usersRepo = new UserRepository(db);
    const pins = new PinService(db, { minLength: 4, maxLength: 6, maxAttempts: 3, lockoutMinutes: 30 }, clock);
    const sessions = new SessionService(db, 180, clock);
    const provisioning = new WalletProvisioningService({
      db,
      gateway,
      walletSigner: new DevTestnetSigner(db, randomBytes(32), "testnet"),
      platformSigner: new EnvPlatformSigner(platform.secret()),
      startingBalanceXlm: "3",
      confirm: (gw, hash) => gw.getTransaction(hash),
    });
    payments = new SpyPayments();
    engine = new UssdEngine({
      sessions,
      auth: new AuthService(db, usersRepo, pins, sessions),
      registration: new RegistrationService({ db, pins, users: usersRepo, provisioning, log: () => {} }),
      pins,
      users: usersRepo,
      balances: new BalanceService(gateway),
      history: new HistoryService(db),
      payments,
      access: { canRegister: (e164: string) => invited === null || invited.has(e164) },
      pinPolicy: { minLength: 4, maxLength: 6 },
      get network() {
        return network;
      },
      log: () => {},
      clock,
    });
  });
  afterEach(async () => {
    invited = null;
    network = "testnet";
    await close();
  });

  /** One dial of the service code from `phone`. */
  function dial(phone: string, provider = "simulator") {
    const sessionId = `test-session-${++seq}`;
    const send = async (input: string) => {
      const r = await engine.handle({ provider, sessionId, phoneNumber: phone, input });
      allScreens.push(r);
      return r;
    };
    return { send, start: () => send("") };
  }

  async function register(phone: string, pin = PIN) {
    const s = dial(phone);
    await s.start();
    await s.send("1");
    await s.send("1");
    await s.send(pin);
    return s.send(pin);
  }

  async function login(phone: string, pin = PIN) {
    const s = dial(phone);
    await s.start();
    await s.send("2");
    const r = await s.send(pin);
    return { ...s, screen: r };
  }

  describe("welcome and registration", () => {
    it("shows the PRD welcome menu", async () => {
      expect(await dial(A).start()).toEqual({
        type: "CON",
        message: "Welcome to Sauki\n1. Create account\n2. Login\n3. Help",
      });
    });

    it("says in Help whether the money is real", async () => {
      const help = async () => {
        const s = dial(A);
        await s.start();
        return (await s.send("3")).message;
      };
      expect(await help()).toMatch(/Testnet demo/);
      network = "public";
      expect(await help()).toMatch(/real money/);
      expect(await help()).not.toMatch(/test/i);
    });

    it("registers through USSD and creates the user's own wallet", async () => {
      const s = dial(A);
      await s.start();
      expect((await s.send("1")).message).toBe(`Create an account for\n${A}?\n1. Yes\n2. No`);
      expect((await s.send("1")).message).toMatch(/^Create a 4-6 digit PIN\./);
      expect((await s.send(PIN)).message).toBe("Re-enter your PIN:");
      expect(await s.send(PIN)).toEqual({
        type: "END",
        message: "Your account has been created successfully. Your Stellar wallet is ready.",
      });
      const [u] = await db.select().from(users);
      expect(u!.phoneNumber).toBe(A);
      expect(u!.accountStatus).toBe("active");
    });

    it("asks again when the PINs do not match or the PIN is weak", async () => {
      const s = dial(A);
      await s.start();
      await s.send("1");
      await s.send("1");
      expect((await s.send("1234")).message).toMatch(/^That PIN is too easy to guess\.\nCreate a/);
      expect((await s.send("12")).message).toMatch(/^PIN must be 4-6 digits\./);
      await s.send(PIN);
      expect((await s.send("2581")).message).toMatch(/^PINs did not match\. Try again\.\nCreate a/);
      await s.send(PIN);
      expect((await s.send(PIN)).type).toBe("END");
    });

    it("refuses a second registration for the same number", async () => {
      await register(A);
      const s = dial(A);
      await s.start();
      expect(await s.send("1")).toMatchObject({ type: "END", message: expect.stringMatching(/already has an account/) });
    });

    it("explains when a number is not supported", async () => {
      expect(await dial("+4930123456").start()).toMatchObject({ type: "END", message: expect.stringMatching(/not yet available/) });
    });

    it("rejects invalid menu choices without losing the session", async () => {
      const s = dial(A);
      await s.start();
      expect((await s.send("9")).message).toMatch(/^Invalid choice\.\nWelcome to Sauki/);
    });
  });

  describe("login", () => {
    beforeEach(() => register(A));

    it("logs in to the main menu", async () => {
      const { screen } = await login(A);
      expect(screen).toEqual({
        type: "CON",
        message:
          "Welcome back\n1. Check balance\n2. Send money\n3. Receive money\n4. Transaction history\n5. My wallet address\n6. Account settings",
      });
    });

    it("counts wrong PINs and locks the account", async () => {
      const s = dial(A);
      await s.start();
      await s.send("2");
      expect((await s.send("0000")).message).toMatch(/^Wrong PIN\. 2 attempts left\.\nEnter your PIN:/);
      expect((await s.send("0001")).message).toMatch(/^Wrong PIN\. 1 attempt left\./);
      expect(await s.send("0002")).toMatchObject({ type: "END", message: expect.stringMatching(/^Too many wrong PINs\. .* locked until \d\d:\d\d UTC\.$/) });
      expect((await login(A)).screen).toMatchObject({ type: "END", message: expect.stringMatching(/locked/) });
    });

    it("tells unregistered numbers to register", async () => {
      const s = dial(B);
      await s.start();
      expect(await s.send("2")).toMatchObject({ type: "END", message: expect.stringMatching(/not registered/) });
    });

    it("never reaches logged-in menus without a PIN", async () => {
      const s = dial(B);
      await s.start(); // B is not logged in; try to jump straight to main-menu options
      expect((await s.send("1")).message).toMatch(/Create an account/);
    });

    it("ends expired sessions", async () => {
      const s = dial(A);
      await s.start();
      now = new Date(now.getTime() + 181_000);
      expect(await s.send("2")).toEqual({ type: "END", message: "Your session has expired. Please dial again." });
    });
  });

  describe("main menu (logged in)", () => {
    let wallet: string;
    beforeEach(async () => {
      await register(A);
      wallet = (await db.select().from(users))[0]!.stellarPublicKey!;
    });

    it("shows balances read from Stellar, spendable XLM excluding the reserve", async () => {
      const s = await login(A);
      expect(await s.send("1")).toEqual({
        type: "CON",
        message: "Balance (Testnet test tokens)\nUSDC: 0.00\nXLM: 1.50\n(1.50 XLM held as network reserve)\n0. Back",
      });
      expect((await s.send("0")).message).toMatch(/^Welcome back/);
    });

    it("shows the wallet address and phone number for receiving", async () => {
      const s = await login(A);
      expect((await s.send("5")).message).toContain(wallet);
      await s.send("0");
      await s.send("3");
      expect((await s.send("1")).message).toContain(wallet);
      await s.send("0");
      expect((await s.send("2")).message).toBe(`Your number: ${A}\nRegistered users can send you money using this number.\n0. Back`);
    });

    it("shows recent transactions and their details", async () => {
      const s = await login(A);
      expect((await s.send("4")).message).toBe("No transactions yet.\n0. Back");
      const [u] = await db.select().from(users);
      await db.insert(transactions).values({
        userId: u!.id,
        transactionType: "deposit",
        assetCode: "USDC",
        assetIssuer: gateway.network.usdc.issuer,
        amount: "25.5",
        sourceAddress: Keypair.random().publicKey(),
        stellarTransactionHash: "a".repeat(64),
        status: "successful",
      });
      await s.send("0");
      expect((await s.send("4")).message).toBe("Recent transactions:\n1. +25.50 USDC OK\nReply 1 for details\n0. Back");
      const detail = await s.send("1");
      expect(detail.message).toMatch(/^Received 25\.50 USDC\nFrom G[A-Z2-7]{4}\.\.\.[A-Z2-7]{4}\n.* UTC\nStatus: Successful\nRef: a{64}\n0\. Back$/);
    });

    it("shows account details and logs out", async () => {
      const s = await login(A);
      await s.send("6");
      expect((await s.send("1")).message).toMatch(/Number: \+2348031234567\nCountry: Nigeria\nWallet: Active\nNetwork: Stellar Testnet/);
      await s.send("0");
      expect(await s.send("3")).toEqual({ type: "END", message: "You have been logged out. Goodbye." });
    });

    it("explains when the wallet is still being set up, on one screen", async () => {
      const s = await login(A);
      await db.update(wallets).set({ provisioningStatus: "pending" });
      await s.send("2");
      expect((await s.send("1")).message).toMatch(/^Your wallet is still being set up\. Try again soon\.\nWelcome back\n1\. /);
    });

    describe("changing the PIN", () => {
      const NEW = "7391";
      /** Logs in and opens Settings > Change PIN. */
      async function openChangePin() {
        const s = await login(A);
        await s.send("6");
        expect((await s.send("2")).message).toBe("Choose a new 4-6 digit PIN:\n0. Back");
        return s;
      }
      const loginText = async (pin: string) => (await login(A, pin)).screen.message;

      it("saves the new PIN only after the current one, and the old one stops working", async () => {
        const s = await openChangePin();
        expect((await s.send(NEW)).message).toBe("Enter the new PIN again:");
        expect((await s.send(NEW)).message).toBe("Now enter your current PIN to save the change:");
        expect(await loginText(PIN)).toContain("Welcome back"); // nothing has changed yet
        const done = await s.send(PIN);
        expect(done).toEqual({ type: "END", message: expect.stringContaining("Your PIN has been changed.") });
        expect(await loginText(PIN)).toContain("Wrong PIN. 2 attempts left.");
        expect(await loginText(NEW)).toContain("Welcome back");
      });

      it("refuses weak, mismatched and unchanged PINs", async () => {
        const s = await openChangePin();
        expect((await s.send("1234")).message).toContain("That PIN is too easy to guess.");
        expect((await s.send("12")).message).toContain("PIN must be 4-6 digits.");
        await s.send(NEW);
        expect((await s.send("7392")).message).toContain("PINs did not match.");
        await s.send(PIN);
        await s.send(PIN);
        expect((await s.send(PIN)).message).toContain("That is already your PIN.");
        expect(await loginText(PIN)).toContain("Welcome back");
      });

      it("counts wrong current PINs and locks the account like any other PIN entry", async () => {
        const s = await openChangePin();
        await s.send(NEW);
        await s.send(NEW);
        expect((await s.send("1111")).message).toContain("Wrong PIN. 2 attempts left.");
        await s.send("1111");
        expect(await s.send("1111")).toEqual({ type: "END", message: expect.stringContaining("Your account is locked") });
        const [u] = await db.select().from(users);
        expect(u!.lockedUntil).not.toBeNull();
      });

      it("closes the user's other open sessions", async () => {
        const other = await login(A);
        const s = await openChangePin();
        await s.send(NEW);
        await s.send(NEW);
        await s.send(PIN);
        expect((await other.send("1")).message).not.toContain("USDC");
      });

      it("never keeps the new PIN in the session, only its hash", async () => {
        const s = await openChangePin();
        await s.send(NEW);
        const rows = JSON.stringify(await db.select().from(ussdSessions));
        expect(rows).not.toContain(NEW);
        expect(rows).toContain("$argon2id$");
      });
    });
  });

  describe("send money", () => {
    beforeEach(async () => {
      await register(A);
      await register(B, "7391");
    });

    it("rejects unregistered recipients with the PRD message", async () => {
      const s = await login(A);
      await s.send("2");
      await s.send("1");
      expect(await s.send("0809 999 9999")).toEqual({ type: "END", message: NOT_REGISTERED });
    });

    it("refuses sending to yourself", async () => {
      const s = await login(A);
      await s.send("2");
      await s.send("1");
      expect((await s.send(A)).message).toMatch(/^You cannot send money to yourself\./);
    });

    it("walks recipient -> asset -> amount -> summary -> PIN and hands a PIN-verified request to payments", async () => {
      const s = await login(A);
      await s.send("2");
      await s.send("1");
      expect((await s.send("0802 123 4567")).message).toBe("Send to registered user\n+234 *** *** 4567?\n1. Yes\n2. No");
      expect((await s.send("1")).message).toBe("Choose what to send:\n1. USDC\n2. XLM\n0. Back");
      expect((await s.send("2")).message).toBe("Enter amount of XLM to send:\nAvailable: 1.50 XLM\n0. Back");
      expect((await s.send("abc")).message).toMatch(/^Enter a valid amount/);
      expect((await s.send("5")).message).toMatch(/^Insufficient balance\./);
      expect((await s.send("1.25")).message).toBe(
        "Confirm payment\nSend 1.25 XLM\nTo +234 *** *** 4567\nNetwork fee: free, paid by Sauki\n1. Confirm\n2. Cancel",
      );
      expect((await s.send("1")).message).toBe("Enter your PIN to confirm:");
      expect((await s.send("0000")).message).toMatch(/^Wrong PIN\. 2 attempts left\./);
      expect(payments.requests).toHaveLength(0);

      expect(await s.send(PIN)).toEqual({ type: "END", message: "Sending is not enabled in this build yet. No money was moved." });
      expect(payments.requests).toHaveLength(1);
      const req = payments.requests[0]!;
      const [b] = await db.select().from(users).where((await import("drizzle-orm")).eq(users.phoneNumber, B));
      expect(req).toMatchObject({ asset: "XLM", amount: "1.25", recipient: { kind: "phone", userId: b!.id } });
      expect(req.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
      expect(req.pinVerification.userId).toBe(req.senderUserId);
    });

    it("reports a confirmed payment with its Stellar reference", async () => {
      payments.outcome = { status: "successful", transactionHash: "f".repeat(64) };
      const s = await login(A);
      for (const i of ["2", "1", B, "1", "2", "1", "1"]) await s.send(i);
      expect(await s.send(PIN)).toEqual({
        type: "END",
        message: `Payment successful.\n1.00 XLM to +234 *** *** 4567\nRef: ${"f".repeat(64)}`,
      });
    });

    it("never reports a pending payment as successful", async () => {
      payments.outcome = { status: "pending", transactionHash: "e".repeat(64) };
      const s = await login(A);
      for (const i of ["2", "1", B, "1", "2", "1", "1"]) await s.send(i);
      const r = await s.send(PIN);
      expect(r.message).toMatch(/^Payment submitted and awaiting network confirmation/);
      expect(r.message).not.toMatch(/successful/i);
    });

    it("sends to an external address and can be cancelled at the summary", async () => {
      const external = Keypair.random().publicKey();
      const s = await login(A);
      await s.send("2");
      await s.send("2");
      expect((await s.send("GABC")).message).toMatch(/^Invalid Stellar address\./);
      expect((await s.send(external.toLowerCase())).message).toMatch(/^Choose what to send/);
      await s.send("1");
      expect((await s.send("1")).message).toMatch(/^Insufficient balance\./); // no USDC yet
      expect((await s.send("0")).message).toMatch(/^Choose what to send/); // back to asset choice
      expect((await s.send("2")).message).toMatch(/^Enter amount of XLM/);
    });

    it("cancels from the summary back to the main menu", async () => {
      const s = await login(A);
      for (const i of ["2", "2", Keypair.random().publicKey(), "2"]) await s.send(i);
      expect((await s.send("1")).message).toMatch(/^Confirm payment\nSend 1\.00 XLM\nTo G[A-Z2-7]{4}\.\.\./);
      expect((await s.send("2")).message).toMatch(/^Payment cancelled\.\nWelcome back/);
      expect(payments.requests).toHaveLength(0);
    });

    describe("dialling again after a dropped session", () => {
      const toSummary = ["2", "1", B, "1", "2", "1"];
      async function earlier(over: Partial<typeof transactions.$inferInsert>) {
        const rows = await db.select().from(users);
        const id = (p: string) => rows.find((u) => u.phoneNumber === p)!.id;
        await db.insert(transactions).values({
          userId: id(A), recipientUserId: id(B), transactionType: "send_phone", assetCode: "XLM", amount: "1", createdAt: now, ...over,
        });
      }
      async function again() {
        const s = await login(A);
        let r = s.screen;
        for (const i of toSummary) r = await s.send(i);
        return { ...s, screen: r };
      }

      it("warns while the last payment is still pending, whatever it was for", async () => {
        await earlier({ status: "pending", amount: "0.2" });
        const s = await again();
        expect(s.screen.message).toBe(
          "Your last payment is not confirmed yet.\nSending now could pay twice.\n1. Check history\n2. Send anyway\n3. Cancel",
        );
        expect((await s.send("1")).message).toMatch(/^Recent transactions:\n1\. -0\.20 XLM Pending/);
        expect(payments.requests).toHaveLength(0);
      });

      it("warns when the same payment already went through, and still allows it on purpose", async () => {
        await earlier({ status: "successful", createdAt: new Date(now.getTime() - 2 * 60_000) });
        const s = await again();
        expect(s.screen.message).toMatch(/^You already sent 1\.00 XLM to \+234 \*\*\* \*\*\* 4567\n2 min ago\. Send it again\?/);
        expect((await s.send("9")).message).toMatch(/You already sent/); // a wrong key does not skip the warning
        expect((await s.send("2")).message).toMatch(/^Confirm payment\nSend 1\.00 XLM/);
        await s.send("1");
        expect(payments.requests).toHaveLength(0); // the PIN is still needed
        await s.send(PIN);
        expect(payments.requests).toHaveLength(1);
      });

      it("can be cancelled without sending", async () => {
        await earlier({ status: "pending" });
        const s = await again();
        expect((await s.send("3")).message).toMatch(/^Payment cancelled\.\nWelcome back/);
        expect(payments.requests).toHaveLength(0);
      });

      it.each([
        ["failed", { status: "failed" as const }],
        ["for another amount", { status: "successful" as const, amount: "1.5" }],
        ["older than 10 minutes", { status: "successful" as const, age: 11 }],
      ])("does not warn when the earlier payment was %s", async (_, { age = 0, ...over }: { status: "failed" | "successful"; amount?: string; age?: number }) => {
        await earlier({ ...over, createdAt: new Date(now.getTime() - age * 60_000) });
        expect((await again()).screen.message).toMatch(/^Confirm payment/);
      });

      it("warns for a wallet address too, but not about someone else's payments", async () => {
        const address = Keypair.random().publicKey();
        await earlier({ status: "successful", recipientUserId: null, transactionType: "send_external", destinationAddress: address });
        const s = await login(A);
        for (const i of ["2", "2", address, "2"]) await s.send(i);
        expect((await s.send("1")).message).toMatch(/^You already sent 1\.00 XLM to G.*\njust now\./);
        const other = await login(B, "7391");
        for (const i of ["2", "2", address, "2"]) await other.send(i);
        expect((await other.send("1")).message).toMatch(/^Confirm payment/);
      });
    });

    it("gives each summary its own idempotency key", async () => {
      const keys: string[] = [];
      for (let n = 0; n < 2; n++) {
        const s = await login(A);
        for (const i of ["2", "1", B, "1", "2", "1", "1"]) await s.send(i);
        await s.send(PIN);
        keys.push(payments.requests.at(-1)!.idempotencyKey);
      }
      expect(keys[0]).not.toBe(keys[1]);
    });
  });

  it("uses the placeholder payment port honestly when no executor is wired", async () => {
    expect(await new PaymentsNotEnabled().send()).toEqual({ status: "unavailable" });
  });

  describe("closed beta", () => {
    it("tells numbers that are not invited before asking for a PIN, and lets invited numbers register", async () => {
      invited = new Set(["+2348031234567"]);
      const outsider = dial("+2348121239876");
      await outsider.start();
      const refused = await outsider.send("1");
      expect(refused).toMatchObject({ type: "END" });
      expect(refused.message).toMatch(/closed beta/);
      expect(await db.select().from(users)).toHaveLength(0);

      const guest = dial("+2348031234567");
      await guest.start();
      expect((await guest.send("1")).message).toMatch(/Create an account for/);
    });
  });
});

describe("gateway adapter", () => {
  it("takes the latest entry of cumulative input", () => {
    expect(latestInput("")).toBe("");
    expect(latestInput("1")).toBe("1");
    expect(latestInput("2*1*08031234567")).toBe("08031234567");
  });

  it("parses form posts and formats CON/END replies", async () => {
    const body = new URLSearchParams({ sessionId: "ATUid_1", phoneNumber: A, serviceCode: "*384*78#", text: "2*2580" });
    const req = new Request("http://x/api/ussd/form", { method: "POST", body });
    expect(await formUrlEncodedAdapter.parse(req)).toEqual({ provider: "form", sessionId: "ATUid_1", phoneNumber: A, input: "2580" });
    const res = formUrlEncodedAdapter.format({ type: "END", message: "Bye" });
    expect(await res.text()).toBe("END Bye");
  });

  it("rejects malformed posts", async () => {
    const req = new Request("http://x", { method: "POST", body: new URLSearchParams({ text: "1" }) });
    expect(await formUrlEncodedAdapter.parse(req)).toBeNull();
  });
});

afterAll(() => {
  // USSD limits: every screen fits one page and uses plain ASCII.
  for (const s of allScreens) {
    expect(s.message.length, s.message).toBeLessThanOrEqual(USSD_MAX_CHARS);
    expect(s.message, s.message).toMatch(/^[\x20-\x7E\n]*$/);
  }
  expect(allScreens.length).toBeGreaterThan(50);
});
