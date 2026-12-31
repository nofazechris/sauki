import { randomBytes, randomUUID } from "node:crypto";
import { Asset, BASE_FEE, Horizon, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PinService } from "@/server/auth/pin-service";
import { BalanceService } from "@/server/balances/balance-service";
import { waitingPayments } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";
import { DepositMonitor } from "@/server/deposits/deposit-monitor";
import { PaymentService } from "@/server/payments/payment-service";
import type { PaymentRequest } from "@/server/payments/port";
import { WaitingPayments } from "@/server/payments/waiting-payments";
import { DevTestnetSigner } from "@/server/signing/dev-signer";
import { EnvPlatformSigner } from "@/server/signing/platform";
import { HorizonGateway } from "@/server/stellar/gateway";
import { resolveNetworkConfig } from "@/server/stellar/network";
import { RegistrationService } from "@/server/users/registration";
import { UserRepository } from "@/server/users/user-repository";
import { WalletProvisioningService } from "@/server/wallets/provisioning";
import { createTestDb } from "../support/db";

/**
 * The PRD §21 demo story on real Stellar Testnet:
 *   two users register → an external wallet deposits XLM and USDC to A → the deposit is
 *   detected → A sends USDC to B by phone number → A sends XLM to an external address.
 * Then the part that is new: Sauki pays the fees, and A sends money to numbers that haven't
 * joined. One owner joins and receives it; the other never does, and it comes back.
 *
 * Circle's Testnet USDC needs their faucet, so this test issues its own "USDC" from a fresh
 * issuer account and points the app's USDC config at it. The code path (code + issuer
 * matching, trustlines, payments) is identical.
 *
 *   npm run test:testnet
 */
describe.skipIf(!process.env.RUN_TESTNET_TESTS)("live Testnet payments", () => {
  const issuer = Keypair.random();
  const external = Keypair.random();
  const platform = Keypair.random();
  const net = resolveNetworkConfig("testnet", { usdcIssuer: issuer.publicKey() });
  const gateway = new HorizonGateway(net);
  const horizon = new Horizon.Server(net.horizonUrl);
  const USDC = new Asset("USDC", issuer.publicKey());
  const explorer = (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`;

  let db: AppDatabase;
  let close: () => Promise<void>;

  async function submitAs(signers: Keypair[], source: string, ops: Parameters<TransactionBuilder["addOperation"]>[0][]) {
    const b = new TransactionBuilder(await horizon.loadAccount(source), { fee: BASE_FEE, networkPassphrase: net.networkPassphrase });
    ops.forEach((o) => b.addOperation(o));
    const tx = b.setTimeout(60).build();
    signers.forEach((k) => tx.sign(k));
    return horizon.submitTransaction(tx);
  }

  beforeAll(async () => {
    ({ db, close } = await createTestDb());
    await Promise.all([issuer, external, platform].map((k) => gateway.fundWithFriendbot(k.publicKey())));
    // The external wallet trusts our test USDC and receives 100 from the issuer.
    await submitAs([external], external.publicKey(), [Operation.changeTrust({ asset: USDC })]);
    await submitAs([issuer], issuer.publicKey(), [Operation.payment({ destination: external.publicKey(), asset: USDC, amount: "100" })]);
  }, 120_000);
  afterAll(() => close?.());

  it("runs the demo story with verifiable transactions", async () => {
    const platformSigner = new EnvPlatformSigner(platform.secret());
    const signer = new DevTestnetSigner(db, randomBytes(32), "testnet");
    const pins = new PinService(db, { minLength: 4, maxLength: 6, maxAttempts: 3, lockoutMinutes: 30 });
    const provisioning = new WalletProvisioningService({ db, gateway, walletSigner: signer, platformSigner, startingBalanceXlm: "3" });
    const balances = new BalanceService(gateway);
    const holding = { db, gateway, walletSigner: signer, platformSigner };
    const waiting = new WaitingPayments(holding);
    const collected: Promise<unknown>[] = [];
    const registration = new RegistrationService({
      db,
      pins,
      users: new UserRepository(db),
      provisioning,
      walletWaitMs: 60_000,
      onWalletReady: (id) => waiting.claimFor(id),
      keepAlive: (work) => void collected.push(work),
    });
    const paymentDeps = { db, gateway, walletSigner: signer, platformSigner, balances, trustlines: provisioning, confirmWaitMs: 20_000 };
    const payments = new PaymentService({ ...paymentDeps, waiting });
    const deposits = new DepositMonitor({ db, gateway, platformPublicKey: platform.publicKey() });

    async function sendFromA(recipient: PaymentRequest["recipient"], asset: "USDC" | "XLM", amount: string, via = payments) {
      const pin = await pins.verifyUserPin(a.id, "2580");
      if (!pin.ok) throw new Error("pin");
      const r = await via.send({ senderUserId: a.id, recipient, asset, amount, idempotencyKey: randomUUID(), pinVerification: pin.proof });
      if (r.status !== "successful") throw new Error(`payment ${r.status}: ${JSON.stringify(r)}`);
      return r.transactionHash;
    }

    // 1–3. Two users register and get their own wallets.
    const regA = await registration.registerWithPin({ phoneNumber: "+2348031234567", pin: "2580", pinConfirmation: "2580" });
    const regB = await registration.registerWithPin({ phoneNumber: "+2348121239876", pin: "7391", pinConfirmation: "7391" });
    if (!regA.ok || regA.wallet.status !== "active" || !regB.ok || regB.wallet.status !== "active") throw new Error("registration");
    const a = { id: regA.user.id, pk: regA.wallet.publicKey };
    const b = { id: regB.user.id, pk: regB.wallet.publicKey };

    // 4–5. An external wallet sends XLM and USDC to A's address.
    const dep = await submitAs([external], external.publicKey(), [
      Operation.payment({ destination: a.pk, asset: Asset.native(), amount: "5" }),
      Operation.payment({ destination: a.pk, asset: USDC, amount: "50" }),
    ]);
    console.log(`external deposit to A: ${explorer(dep.hash)}`);
    expect(await deposits.syncUser(a.id)).toBe(2);

    // 6. A's balance, read from Stellar.
    const balA = await balances.getBalances(a.pk);
    expect(balA?.usdc?.available).toBe("50.0000000");
    expect(balA?.xlm.total).toBe("8.0000000");

    // 7. A sends 10 USDC to B by phone number, authorised by PIN.
    const toB = await sendFromA({ kind: "phone", userId: b.id }, "USDC", "10");
    console.log(`A -> B 10 USDC by phone: ${explorer(toB)}`);

    // 8. B's balance updated on-chain; not double-counted as an external deposit.
    expect((await balances.getBalances(b.pk))?.usdc?.available).toBe("10.0000000");
    expect(await deposits.syncUser(b.id)).toBe(0);

    // A also pays an external wallet in XLM, and is charged exactly that: Sauki paid both fees.
    const toExternal = await sendFromA({ kind: "address", address: external.publicKey() }, "XLM", "1");
    console.log(`A -> external 1 XLM: ${explorer(toExternal)}`);
    expect((await balances.getBalances(a.pk))?.xlm.total).toBe("7.0000000");
    const paid = await horizon.transactions().transaction(toExternal).call();
    expect(paid).toMatchObject({ successful: true, fee_account: platform.publicKey(), source_account: a.pk });

    // 9. A sends 5 USDC to a number that isn't on Sauki. Its owner joins, and it is theirs.
    const newcomer = "+2349061112233";
    const held = await sendFromA({ kind: "new_number", phone: newcomer }, "USDC", "5");
    console.log(`A -> a number not on Sauki, 5 USDC waiting: ${explorer(held)}`);
    expect(await waiting.summaryFor(newcomer)).toEqual({ count: 1, only: { amount: "5.0000000", assetCode: "USDC" } });
    const regC = await registration.registerWithPin({ phoneNumber: newcomer, pin: "4826", pinConfirmation: "4826" });
    if (!regC.ok || regC.wallet.status !== "active") throw new Error("newcomer registration");
    await Promise.all(collected);
    expect((await balances.getBalances(regC.wallet.publicKey))?.usdc?.available).toBe("5.0000000");
    expect(await waiting.summaryFor(newcomer)).toBeNull();

    // 10. The same to someone who never joins, with a short wait instead of 7 days: it comes back.
    const brief = new WaitingPayments({ ...holding, holdSeconds: 15 });
    const lost = await sendFromA({ kind: "new_number", phone: "+2347031112233" }, "USDC", "3", new PaymentService({ ...paymentDeps, waiting: brief }));
    console.log(`A -> a number that never joins, 3 USDC waiting: ${explorer(lost)}`);
    expect((await balances.getBalances(a.pk))?.usdc?.available).toBe("32.0000000");
    await expect.poll(() => brief.settleDue(), { timeout: 60_000, interval: 3_000 }).toBe(1);
    expect((await balances.getBalances(a.pk))?.usdc?.available).toBe("35.0000000");
    expect((await balances.getBalances(a.pk))?.xlm.total).toBe("7.0000000"); // still not a stroop in fees
    const settled = await db.select().from(waitingPayments);
    settled.forEach((w) => console.log(`${w.status}: ${explorer(w.settleHash!)}`));
    expect(settled.map((w) => w.status).sort()).toEqual(["claimed", "returned"]);

    // Every hash is verifiable on Horizon.
    for (const hash of [toB, toExternal, held, lost, ...settled.map((w) => w.settleHash!)]) {
      expect(await gateway.getTransaction(hash)).toMatchObject({ status: "successful" });
    }
  }, 240_000);
});
