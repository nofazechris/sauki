import { randomBytes } from "node:crypto";
import { Account, Asset, Keypair, Networks, Operation, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PinVerification } from "@/server/auth/pin-proof";
import { PinService } from "@/server/auth/pin-service";
import { devSignerKeys, serverSignerKeys, wallets } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";
import { issueSigningAuthorization } from "@/server/signing/authorization";
import { decryptSecret, encryptSecret } from "@/server/signing/crypto";
import { DevTestnetSigner } from "@/server/signing/dev-signer";
import { ServerEncryptedSigner } from "@/server/signing/server-encrypted-signer";
import { EnvPlatformSigner } from "@/server/signing/platform";
import { SigningError, type SigningAuthorization } from "@/server/signing/types";
import { createTestDb, insertUser, TEST_PIN } from "./support/db";

const USDC = new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");

function buildTx(source: string, ops: Parameters<TransactionBuilder["addOperation"]>[0][]): Transaction {
  const b = new TransactionBuilder(new Account(source, "1"), { fee: "100", networkPassphrase: Networks.TESTNET });
  ops.forEach((op) => b.addOperation(op));
  return b.setTimeout(60).build();
}

function signedBy(tx: Transaction, publicKey: string): boolean {
  const kp = Keypair.fromPublicKey(publicKey);
  return tx.signatures.some((s) => kp.verify(Buffer.from(tx.hash()), Buffer.from(s.signature.value)));
}

describe("AES-256-GCM key envelope", () => {
  const key = randomBytes(32);
  const pk = Keypair.random().publicKey();

  it("round-trips and never contains the plaintext", () => {
    const secret = Keypair.random().secret();
    const env = encryptSecret(secret, key, pk);
    expect(env).not.toContain(secret);
    expect(decryptSecret(env, key, pk)).toBe(secret);
  });

  it("fails with the wrong master key or when moved to another public key", () => {
    const env = encryptSecret(Keypair.random().secret(), key, pk);
    expect(() => decryptSecret(env, randomBytes(32), pk)).toThrow();
    expect(() => decryptSecret(env, key, Keypair.random().publicKey())).toThrow();
  });

  it("detects tampering", () => {
    const env = encryptSecret(Keypair.random().secret(), key, pk);
    const parts = env.split(".");
    const ct = Buffer.from(parts[3]!, "base64url");
    ct[0] = ct[0]! ^ 0xff;
    parts[3] = ct.toString("base64url");
    expect(() => decryptSecret(parts.join("."), key, pk)).toThrow();
  });
});

describe("DevTestnetSigner", () => {
  let db: AppDatabase;
  let close: () => Promise<void>;
  let signer: DevTestnetSigner;
  const masterKey = randomBytes(32);
  const platform = Keypair.random().publicKey();

  /** A user whose wallet key is held by the signer. */
  async function walletUser(phone = "+2348011111111") {
    const user = await insertUser(db, phone);
    const pk = await signer.createKey();
    await db.insert(wallets).values({ userId: user.id, stellarPublicKey: pk, network: "testnet" });
    return { userId: user.id, pk };
  }

  /** A real proof, obtained the only legitimate way: verifying the user's PIN. */
  async function pinProof(userId: string) {
    const pins = new PinService(db, { minLength: 4, maxLength: 6, maxAttempts: 3, lockoutMinutes: 30 });
    const check = await pins.verifyUserPin(userId, TEST_PIN);
    if (!check.ok) throw new Error("test PIN did not verify");
    return check.proof;
  }

  beforeEach(async () => {
    ({ db, close } = await createTestDb());
    signer = new DevTestnetSigner(db, masterKey, "testnet");
  });
  afterEach(() => close());

  it("refuses to run on the public network", () => {
    expect(() => new DevTestnetSigner(db, masterKey, "public")).toThrow(SigningError);
  });

  it("stores only ciphertext and returns only the public key", async () => {
    const pk = await signer.createKey();
    expect(pk).toMatch(/^G[A-Z2-7]{55}$/);
    const rows = await db.select().from(devSignerKeys);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.encryptedSecret).toMatch(/^v1\./);
    expect(rows[0]!.encryptedSecret).not.toMatch(/S[A-Z2-7]{55}/);
    expect(await signer.hasKey(pk)).toBe(true);
  });

  it("signs a provisioning transaction with a valid authorisation", async () => {
    const { userId, pk } = await walletUser();
    const tx = buildTx(platform, [
      Operation.createAccount({ destination: pk, startingBalance: "3" }),
      Operation.changeTrust({ asset: USDC, source: pk }),
    ]);
    await signer.sign(tx, issueSigningAuthorization({ purpose: "provisioning", publicKey: pk, userId, transaction: tx }));
    expect(signedBy(tx, pk)).toBe(true);
  });

  it("rejects an authorisation issued for a different transaction", async () => {
    const { userId, pk } = await walletUser();
    const tx1 = buildTx(platform, [Operation.changeTrust({ asset: USDC, source: pk })]);
    const tx2 = buildTx(platform, [Operation.changeTrust({ asset: USDC, source: pk, limit: "5" })]);
    const auth = issueSigningAuthorization({ purpose: "trustline", publicKey: pk, userId, transaction: tx1 });
    await expect(signer.sign(tx2, auth)).rejects.toMatchObject({ code: "hash_mismatch" });
  });

  it("rejects replayed and expired authorisations", async () => {
    const { userId, pk } = await walletUser();
    const tx = buildTx(platform, [Operation.changeTrust({ asset: USDC, source: pk })]);
    const auth = issueSigningAuthorization({ purpose: "trustline", publicKey: pk, userId, transaction: tx });
    await signer.sign(tx, auth);
    await expect(signer.sign(tx, auth)).rejects.toMatchObject({ code: "replayed" });

    const expired = issueSigningAuthorization({
      purpose: "trustline",
      publicKey: pk,
      userId,
      transaction: tx,
      now: Date.now() - 120_000,
    });
    await expect(signer.sign(tx, expired)).rejects.toMatchObject({ code: "expired" });
  });

  it("rejects hand-built authorisation objects", async () => {
    const { userId, pk } = await walletUser();
    const tx = buildTx(platform, [Operation.changeTrust({ asset: USDC, source: pk })]);
    const forged = {
      id: "x",
      purpose: "trustline",
      publicKey: pk,
      userId,
      transactionHash: Buffer.from(tx.hash()).toString("hex"),
      expiresAtMs: Date.now() + 60_000,
    } as unknown as SigningAuthorization;
    await expect(signer.sign(tx, forged)).rejects.toMatchObject({ code: "unauthorized" });
  });

  it("refuses operations outside the authorised purpose", async () => {
    const { userId, pk } = await walletUser();
    const payment = buildTx(pk, [Operation.payment({ destination: platform, asset: Asset.native(), amount: "1" })]);
    const auth = issueSigningAuthorization({ purpose: "provisioning", publicKey: pk, userId, transaction: payment });
    await expect(signer.sign(payment, auth)).rejects.toMatchObject({ code: "policy_violation" });
  });

  it("refuses a key that is not this user's wallet", async () => {
    const a = await walletUser("+2348011111111");
    const b = await walletUser("+2348022222222");
    const tx = buildTx(platform, [Operation.changeTrust({ asset: USDC, source: b.pk })]);
    const auth = issueSigningAuthorization({ purpose: "trustline", publicKey: b.pk, userId: a.userId, transaction: tx });
    await expect(signer.sign(tx, auth)).rejects.toMatchObject({ code: "unauthorized" });
  });

  it("refuses keys it does not hold", async () => {
    const user = await insertUser(db);
    const stranger = Keypair.random().publicKey();
    await db.insert(wallets).values({ userId: user.id, stellarPublicKey: stranger, network: "testnet" });
    const tx = buildTx(platform, [Operation.changeTrust({ asset: USDC, source: stranger })]);
    const auth = issueSigningAuthorization({ purpose: "trustline", publicKey: stranger, userId: user.id, transaction: tx });
    await expect(signer.sign(tx, auth)).rejects.toMatchObject({ code: "unknown_key" });
  });

  describe("payments", () => {
    const payTx = (pk: string) =>
      buildTx(pk, [Operation.payment({ destination: platform, asset: Asset.native(), amount: "1" })]);

    it("signs a payment authorised by a fresh PIN proof", async () => {
      const { userId, pk } = await walletUser();
      const tx = payTx(pk);
      const auth = issueSigningAuthorization({
        purpose: "payment",
        publicKey: pk,
        userId,
        transaction: tx,
        pinVerification: await pinProof(userId),
      });
      await signer.sign(tx, auth);
      expect(signedBy(tx, pk)).toBe(true);
    });

    it("refuses a forged PIN proof", () => {
      const forged = { userId: "anyone", verifiedAtMs: Date.now() } as unknown as PinVerification;
      expect(() =>
        issueSigningAuthorization({
          purpose: "payment",
          publicKey: platform,
          userId: "anyone",
          transaction: payTx(platform),
          pinVerification: forged,
        }),
      ).toThrow(/not_genuine/);
    });

    it("refuses to reuse a PIN proof for a second payment", async () => {
      const { userId, pk } = await walletUser();
      const proof = await pinProof(userId);
      issueSigningAuthorization({ purpose: "payment", publicKey: pk, userId, transaction: payTx(pk), pinVerification: proof });
      expect(() =>
        issueSigningAuthorization({ purpose: "payment", publicKey: pk, userId, transaction: payTx(pk), pinVerification: proof }),
      ).toThrow(/already_used/);
    });

    it("refuses another user's PIN proof", async () => {
      const a = await walletUser("+2348011111111");
      const b = await walletUser("+2348022222222");
      const proofA = await pinProof(a.userId);
      expect(() =>
        issueSigningAuthorization({
          purpose: "payment",
          publicKey: b.pk,
          userId: b.userId,
          transaction: payTx(b.pk),
          pinVerification: proofA,
        }),
      ).toThrow(/wrong_user/);
    });

    it("refuses a stale PIN proof", async () => {
      const { userId, pk } = await walletUser();
      const proof = await pinProof(userId);
      expect(() =>
        issueSigningAuthorization({
          purpose: "payment",
          publicKey: pk,
          userId,
          transaction: payTx(pk),
          pinVerification: proof,
          now: Date.now() + 10 * 60_000,
        }),
      ).toThrow(/expired/);
    });
  });
});

describe("EnvPlatformSigner", () => {
  it("may create accounts and pay fees but never send payments", async () => {
    const kp = Keypair.random();
    const signer = new EnvPlatformSigner(kp.secret());
    const user = Keypair.random().publicKey();

    const create = buildTx(kp.publicKey(), [Operation.createAccount({ destination: user, startingBalance: "3" })]);
    await signer.sign(create);
    expect(signedBy(create, kp.publicKey())).toBe(true);

    const pay = buildTx(kp.publicKey(), [Operation.payment({ destination: user, asset: Asset.native(), amount: "100" })]);
    await expect(signer.sign(pay)).rejects.toMatchObject({ code: "policy_violation" });
  });

  describe("paying a user's network fee", () => {
    const platform = Keypair.random();
    const user = Keypair.random();
    const signer = new EnvPlatformSigner(platform.secret());
    const payment = (from: string, source?: string) =>
      buildTx(from, [Operation.payment({ destination: Keypair.random().publicKey(), asset: USDC, amount: "5", source })]);
    const bump = (inner: Transaction, fee = "50000", payer = platform.publicKey()) =>
      TransactionBuilder.buildFeeBumpTransaction(payer, fee, inner, Networks.TESTNET);

    it("signs a fee-bump around a transaction the user has signed", async () => {
      const inner = payment(user.publicKey());
      inner.sign(user);
      const b = bump(inner);
      await signer.signFeeBump(b);
      expect(b.signatures.some((s) => platform.verify(Buffer.from(b.hash()), Buffer.from(s.signature.value)))).toBe(true);
    });

    it("refuses unsigned transactions, its own money, another payer and a fee above the cap", async () => {
      const refused = async (b: ReturnType<typeof bump>) =>
        expect(signer.signFeeBump(b)).rejects.toMatchObject({ code: "policy_violation" });
      await refused(bump(payment(user.publicKey()))); // nobody signed it

      const own = payment(platform.publicKey());
      own.sign(platform);
      await refused(bump(own)); // spends from the funding account

      const sneaky = payment(user.publicKey(), platform.publicKey());
      sneaky.sign(user);
      await refused(bump(sneaky)); // a user's transaction that moves the funding account's money

      const fine = payment(user.publicKey());
      fine.sign(user);
      await refused(bump(fine, "50001"));
      await refused(bump(fine, "50000", user.publicKey()));
    });
  });
});

describe("ServerEncryptedSigner (mainnet closed beta without KMS)", () => {
  let db: AppDatabase;
  let close: () => Promise<void>;
  const masterKey = randomBytes(32);

  beforeEach(async () => {
    ({ db, close } = await createTestDb());
  });
  afterEach(() => close());

  it("refuses mainnet unless the operator accepted the risk", () => {
    expect(() => new ServerEncryptedSigner(db, masterKey, "public", { mainnetRiskAccepted: false })).toThrow(
      /MAINNET_KEY_RISK_ACCEPTED/,
    );
    expect(() => new ServerEncryptedSigner(db, masterKey, "public", { mainnetRiskAccepted: true })).not.toThrow();
  });

  it("keeps its keys in its own table, encrypted, and signs with the same checks", async () => {
    const signer = new ServerEncryptedSigner(db, masterKey, "public", { mainnetRiskAccepted: true });
    expect(signer.productionReady).toBe(false);
    const user = await insertUser(db);
    const pk = await signer.createKey();
    await db.insert(wallets).values({ userId: user.id, stellarPublicKey: pk, network: "public" });

    const rows = await db.select().from(serverSignerKeys);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.encryptedSecret).toMatch(/^v1\./);
    expect(rows[0]!.encryptedSecret).not.toMatch(/S[A-Z2-7]{55}/);
    expect(await db.select().from(devSignerKeys)).toHaveLength(0);

    const tx = buildTx(pk, [Operation.changeTrust({ asset: USDC })]);
    await signer.sign(tx, issueSigningAuthorization({ purpose: "trustline", publicKey: pk, userId: user.id, transaction: tx }));
    expect(signedBy(tx, pk)).toBe(true);

    // A payment still needs a fresh PIN proof.
    const pay = buildTx(pk, [Operation.payment({ destination: Keypair.random().publicKey(), asset: Asset.native(), amount: "1" })]);
    await expect(
      signer.sign(pay, issueSigningAuthorization({ purpose: "trustline", publicKey: pk, userId: user.id, transaction: pay })),
    ).rejects.toMatchObject({ code: "policy_violation" });

    // Testnet's dev signer cannot reach mainnet keys, even with the same master key.
    const dev = new DevTestnetSigner(db, masterKey, "testnet");
    expect(await dev.hasKey(pk)).toBe(false);
  });
});

