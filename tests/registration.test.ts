import { randomBytes } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { verifyPinHash } from "@/server/auth/pin-hash";
import { PinService } from "@/server/auth/pin-service";
import { users } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";
import { DevTestnetSigner } from "@/server/signing/dev-signer";
import { EnvPlatformSigner } from "@/server/signing/platform";
import { RegistrationService } from "@/server/users/registration";
import { UserRepository } from "@/server/users/user-repository";
import { WalletProvisioningService } from "@/server/wallets/provisioning";
import { createTestDb } from "./support/db";
import { FakeStellarGateway } from "./support/fake-gateway";

describe("RegistrationService", () => {
  let db: AppDatabase;
  let close: () => Promise<void>;
  let gateway: FakeStellarGateway;
  let pins: PinService;
  let registration: RegistrationService;

  function makeRegistration(provisioning: Pick<WalletProvisioningService, "provisionWallet">, walletWaitMs = 5_000) {
    return new RegistrationService({ db, pins, users: new UserRepository(db), provisioning, walletWaitMs, log: () => {} });
  }

  beforeEach(async () => {
    ({ db, close } = await createTestDb());
    gateway = new FakeStellarGateway();
    const platform = Keypair.random();
    gateway.addAccount(platform.publicKey());
    pins = new PinService(db, { minLength: 4, maxLength: 6, maxAttempts: 3, lockoutMinutes: 30 });
    registration = makeRegistration(
      new WalletProvisioningService({
        db,
        gateway,
        walletSigner: new DevTestnetSigner(db, randomBytes(32), "testnet"),
        platformSigner: new EnvPlatformSigner(platform.secret()),
        startingBalanceXlm: "3",
        confirm: (gw, hash) => gw.getTransaction(hash),
      }),
    );
  });
  afterEach(() => close());

  it("registers a user with a hashed PIN and their own active wallet", async () => {
    const r = await registration.registerWithPin({ phoneNumber: "0803 123 4567", pin: "2580", pinConfirmation: "2580", defaultCountry: "NG" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.user.phoneNumber).toBe("+2348031234567");
    expect(r.user.countryCode).toBe("NG");
    expect(r.user.accountStatus).toBe("active");
    expect(r.wallet.status).toBe("active");
    if (r.wallet.status === "active") {
      expect(r.user.stellarPublicKey).toBe(r.wallet.publicKey);
      expect(await gateway.getAccount(r.wallet.publicKey)).not.toBeNull();
    }
    expect(r.user.pinHash).not.toContain("2580");
    expect(await verifyPinHash(r.user.pinHash, "2580")).toBe(true);
  });

  it("registers two independent users with different wallets", async () => {
    const a = await registration.registerWithPin({ phoneNumber: "+2348031234567", pin: "2580", pinConfirmation: "2580" });
    const b = await registration.registerWithPin({ phoneNumber: "+2348121239876", pin: "7391", pinConfirmation: "7391" });
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok && a.wallet.status === "active" && b.wallet.status === "active") {
      expect(a.wallet.publicKey).not.toBe(b.wallet.publicKey);
    }
  });

  it("rejects a duplicate registration, however the number is written", async () => {
    await registration.registerWithPin({ phoneNumber: "+2348031234567", pin: "2580", pinConfirmation: "2580" });
    const again = await registration.registerWithPin({ phoneNumber: "0803-123-4567", pin: "7391", pinConfirmation: "7391", defaultCountry: "NG" });
    expect(again).toEqual({ ok: false, error: "already_registered" });
    expect(await db.select().from(users)).toHaveLength(1);
  });

  it("handles two parallel registrations of the same number", async () => {
    const input = { phoneNumber: "+2348031234567", pin: "2580", pinConfirmation: "2580" };
    const results = await Promise.all([registration.registerWithPin(input), registration.registerWithPin(input)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, error: "already_registered" }]);
  });

  it.each([
    [{ phoneNumber: "+4930123456", pin: "2580", pinConfirmation: "2580" }, "unsupported_country"],
    [{ phoneNumber: "12345", pin: "2580", pinConfirmation: "2580" }, "invalid_phone"],
    [{ phoneNumber: "+2348031234567", pin: "2580", pinConfirmation: "2581" }, "pin_mismatch"],
    [{ phoneNumber: "+2348031234567", pin: "1234", pinConfirmation: "1234" }, "pin_too_weak"],
    [{ phoneNumber: "+2348031234567", pin: "25", pinConfirmation: "25" }, "pin_format"],
  ])("rejects %o with %s and stores nothing", async (input, error) => {
    expect(await registration.registerWithPin(input)).toEqual({ ok: false, error });
    expect(await db.select().from(users)).toHaveLength(0);
  });

  it("refuses a plaintext PIN where a hash is required", async () => {
    await expect(registration.register({ phoneNumber: "+2348031234567", pinHash: "2580" })).rejects.toThrow(/Argon2id/);
  });

  it("still registers the user when the wallet is slow, reporting it as pending", async () => {
    const slow = makeRegistration({ provisionWallet: () => new Promise(() => {}) }, 50);
    const r = await slow.registerWithPin({ phoneNumber: "+2348031234567", pin: "2580", pinConfirmation: "2580" });
    expect(r).toMatchObject({ ok: true, wallet: { status: "pending" } });
    if (r.ok) expect(r.user.accountStatus).toBe("pending_wallet");
  });

  it("hands slow wallet setup to the host, which can wait for it after the answer", async () => {
    let finish!: () => void;
    const gate = new Promise<void>((r) => (finish = r));
    const kept: Promise<unknown>[] = [];
    const slow = new RegistrationService({
      db,
      pins,
      users: new UserRepository(db),
      provisioning: { provisionWallet: () => gate.then(() => Promise.reject(new Error("late"))) },
      walletWaitMs: 20,
      keepAlive: (work) => kept.push(work),
      log: () => {},
    });
    const r = await slow.registerWithPin({ phoneNumber: "+2348031234567", pin: "2580", pinConfirmation: "2580" });
    expect(r).toMatchObject({ ok: true, wallet: { status: "pending" } });
    expect(kept).toHaveLength(1);
    finish();
    await expect(kept[0]).resolves.toEqual({ status: "pending" }); // never an unhandled rejection
  });

  it("still registers the user when Stellar is unreachable, and can finish the wallet later", async () => {
    const down = makeRegistration({ provisionWallet: () => Promise.reject(new Error("ECONNRESET")) });
    const r = await down.registerWithPin({ phoneNumber: "+2348031234567", pin: "2580", pinConfirmation: "2580" });
    expect(r).toMatchObject({ ok: true, wallet: { status: "pending" } });
    if (!r.ok) return;
    expect(await registration.ensureWallet(r.user.id)).toMatchObject({ status: "active" });
  });

  it("closed beta: refuses numbers that are not invited, before creating anything", async () => {
    const gated = new RegistrationService({
      db,
      pins,
      users: new UserRepository(db),
      provisioning: { provisionWallet: () => Promise.reject(new Error("must not be called")) },
      access: { canRegister: (e164) => e164 === "+2348031234567" },
      log: () => {},
    });
    const r = await gated.registerWithPin({ phoneNumber: "+2348121239876", pin: "2580", pinConfirmation: "2580" });
    expect(r).toEqual({ ok: false, error: "not_invited" });
    expect(await db.select().from(users)).toHaveLength(0);
  });
});
