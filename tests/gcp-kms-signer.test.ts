import { generateKeyPairSync, sign as edSign, type KeyObject } from "node:crypto";
import { Account, Asset, Keypair, Networks, Operation, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PinService } from "@/server/auth/pin-service";
import { kmsSignerKeys, wallets } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";
import { issueSigningAuthorization } from "@/server/signing/authorization";
import {
  GcpKmsPlatformSigner,
  GcpKmsWalletSigner,
  stellarAddressFromPem,
  type KmsApi,
  type KmsProtectionLevel,
} from "@/server/signing/gcp-kms";
import { SigningError } from "@/server/signing/types";
import { USDC_ISSUERS } from "@/server/stellar/network";
import { WalletProvisioningService } from "@/server/wallets/provisioning";
import { createTestDb, insertUser, TEST_PIN } from "./support/db";
import { FakeStellarGateway } from "./support/fake-gateway";

const RING = "projects/sauki-test/locations/europe-west1/keyRings/sauki";

/**
 * Stands in for Cloud KMS with real Ed25519 keys: private keys stay inside this object,
 * exactly as they stay inside Google. Signatures are real, so the fake ledger checks them.
 */
class FakeKms implements KmsApi {
  private readonly keys = new Map<string, { privateKey: KeyObject; pem: string }>();
  readonly created: { keyRing: string; keyId: string; protection: KmsProtectionLevel }[] = [];
  signCalls = 0;
  /** Simulates a broken or wrong key: returns a signature by some other key. */
  tamper = false;

  async createSigningKey(keyRing: string, keyId: string, protection: KmsProtectionLevel): Promise<string> {
    this.created.push({ keyRing, keyId, protection });
    const name = `${keyRing}/cryptoKeys/${keyId}/cryptoKeyVersions/1`;
    this.addKey(name);
    return name;
  }

  addKey(name: string): string {
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    const pem = publicKey.export({ type: "spki", format: "pem" }).toString();
    this.keys.set(name, { privateKey, pem });
    return stellarAddressFromPem(pem);
  }

  async getPublicKeyPem(name: string): Promise<string> {
    const key = this.keys.get(name);
    if (!key) throw new Error("NOT_FOUND");
    return key.pem;
  }

  async sign(name: string, data: Buffer): Promise<Buffer> {
    this.signCalls++;
    const key = this.keys.get(name);
    if (!key) throw new Error("NOT_FOUND");
    if (this.tamper) return edSign(null, data, generateKeyPairSync("ed25519").privateKey);
    return edSign(null, data, key.privateKey);
  }
}

const USDC = new Asset("USDC", USDC_ISSUERS.testnet);

function buildTx(source: string, ops: Parameters<TransactionBuilder["addOperation"]>[0][]): Transaction {
  const b = new TransactionBuilder(new Account(source, "1"), { fee: "100", networkPassphrase: Networks.TESTNET });
  ops.forEach((op) => b.addOperation(op));
  return b.setTimeout(60).build();
}

function signedBy(tx: Transaction, publicKey: string): boolean {
  const kp = Keypair.fromPublicKey(publicKey);
  return tx.signatures.some((s) => kp.verify(Buffer.from(tx.hash()), Buffer.from(s.signature.value)));
}

describe("Google Cloud KMS signer", () => {
  let db: AppDatabase;
  let close: () => Promise<void>;
  let kms: FakeKms;
  let signer: GcpKmsWalletSigner;
  const other = Keypair.random().publicKey();

  async function walletUser(phone = "+2348011111111") {
    const user = await insertUser(db, phone);
    const pk = await signer.createKey();
    await db.insert(wallets).values({ userId: user.id, stellarPublicKey: pk, network: "testnet" });
    return { userId: user.id, pk };
  }

  beforeEach(async () => {
    ({ db, close } = await createTestDb());
    kms = new FakeKms();
    signer = new GcpKmsWalletSigner(db, kms, { keyRing: RING, protection: "software" });
  });
  afterEach(() => close());

  it("creates one KMS key per wallet and stores only its name and public address", async () => {
    const a = await signer.createKey();
    const b = await signer.createKey();
    expect(a).toMatch(/^G[A-Z2-7]{55}$/);
    expect(a).not.toBe(b);
    expect(kms.created).toHaveLength(2);
    expect(kms.created[0]).toMatchObject({ keyRing: RING, protection: "software" });
    expect(kms.created[0]!.keyId).toMatch(/^sauki-wallet-[0-9a-f-]{36}$/);

    const rows = await db.select().from(kmsSignerKeys);
    expect(rows.map((r) => Object.keys(r).sort())).toEqual([
      ["createdAt", "keyVersionName", "publicKey"],
      ["createdAt", "keyVersionName", "publicKey"],
    ]);
    expect(JSON.stringify(rows)).not.toMatch(/S[A-Z2-7]{55}|PRIVATE KEY/);
    expect(await signer.hasKey(a)).toBe(true);
    expect(await signer.hasKey(other)).toBe(false);
  });

  it("signs a payment with a fresh PIN proof, and the signature verifies for the wallet", async () => {
    const { userId, pk } = await walletUser();
    const tx = buildTx(pk, [Operation.payment({ destination: other, asset: Asset.native(), amount: "1" })]);
    const pins = new PinService(db, { minLength: 4, maxLength: 6, maxAttempts: 3, lockoutMinutes: 30 });
    const check = await pins.verifyUserPin(userId, TEST_PIN);
    if (!check.ok) throw new Error("PIN did not verify");
    await signer.sign(
      tx,
      issueSigningAuthorization({ purpose: "payment", publicKey: pk, userId, transaction: tx, pinVerification: check.proof }),
    );
    expect(signedBy(tx, pk)).toBe(true);
  });

  it("never asks KMS to sign without a valid, single-use authorisation", async () => {
    const { userId, pk } = await walletUser();
    const tx = buildTx(pk, [Operation.changeTrust({ asset: USDC })]);
    const auth = issueSigningAuthorization({ purpose: "trustline", publicKey: pk, userId, transaction: tx });
    await signer.sign(tx, auth);
    await expect(signer.sign(tx, auth)).rejects.toMatchObject({ code: "replayed" });

    // Payment operation under a trustline authorisation: policy refuses it.
    const pay = buildTx(pk, [Operation.payment({ destination: other, asset: Asset.native(), amount: "1" })]);
    await expect(
      signer.sign(pay, issueSigningAuthorization({ purpose: "trustline", publicKey: pk, userId, transaction: pay })),
    ).rejects.toMatchObject({ code: "policy_violation" });

    // Hand-built authorisation object.
    const forged = { id: "x", purpose: "trustline", publicKey: pk, userId, transactionHash: "00", expiresAtMs: Date.now() + 1e5 };
    const tx2 = buildTx(pk, [Operation.changeTrust({ asset: USDC })]);
    await expect(signer.sign(tx2, forged as never)).rejects.toBeInstanceOf(SigningError);
    expect(kms.signCalls).toBe(1);
  });

  it("refuses to sign with a key that belongs to another user", async () => {
    const alice = await walletUser("+2348011111111");
    const bob = await walletUser("+2348022222222");
    const tx = buildTx(alice.pk, [Operation.changeTrust({ asset: USDC })]);
    await expect(
      signer.sign(tx, issueSigningAuthorization({ purpose: "trustline", publicKey: alice.pk, userId: bob.userId, transaction: tx })),
    ).rejects.toMatchObject({ code: "unauthorized" });
    expect(kms.signCalls).toBe(0);
  });

  it("attaches nothing when KMS returns a signature that does not verify", async () => {
    const { userId, pk } = await walletUser();
    const tx = buildTx(pk, [Operation.changeTrust({ asset: USDC })]);
    kms.tamper = true;
    await expect(
      signer.sign(tx, issueSigningAuthorization({ purpose: "trustline", publicKey: pk, userId, transaction: tx })),
    ).rejects.toMatchObject({ code: "key_mismatch" });
    expect(tx.signatures).toHaveLength(0);
  });

  it("refuses public keys that are not Ed25519", () => {
    const p256 = generateKeyPairSync("ec", { namedCurve: "P-256" }).publicKey.export({ type: "spki", format: "pem" });
    expect(() => stellarAddressFromPem(p256.toString())).toThrow(/not an Ed25519 key/);
  });

  describe("with the funding account in KMS too", () => {
    const platformVersion = `${RING}/cryptoKeys/sauki-funding/cryptoKeyVersions/1`;

    it("provisions a wallet end to end, with every signature checked by the ledger", async () => {
      const platformPk = kms.addKey(platformVersion);
      const gateway = new FakeStellarGateway();
      gateway.addAccount(platformPk);
      const provisioning = new WalletProvisioningService({
        db,
        gateway,
        walletSigner: signer,
        platformSigner: new GcpKmsPlatformSigner(kms, platformVersion, platformPk),
        startingBalanceXlm: "3",
        confirm: (gw, hash) => gw.getTransaction(hash),
      });
      const user = await insertUser(db);
      const result = await provisioning.provisionWallet(user.id);
      expect(result.status).toBe("active");
      if (result.status !== "active") return;
      const onChain = await gateway.getAccount(result.wallet.stellarPublicKey);
      expect(onChain?.balances.map((b) => b.assetCode).sort()).toEqual(["USDC", "XLM"]);
    });

    it("refuses to sign if the KMS key is not the configured funding account", async () => {
      kms.addKey(platformVersion);
      const claimed = Keypair.random().publicKey();
      const platform = new GcpKmsPlatformSigner(kms, platformVersion, claimed);
      const tx = buildTx(claimed, [Operation.createAccount({ destination: other, startingBalance: "3" })]);
      await expect(platform.sign(tx)).rejects.toMatchObject({ code: "unsafe_configuration" });
      expect(kms.signCalls).toBe(0);
    });

    it("never lets the funding account send payments", async () => {
      const platformPk = kms.addKey(platformVersion);
      const platform = new GcpKmsPlatformSigner(kms, platformVersion, platformPk);
      const tx = buildTx(platformPk, [Operation.payment({ destination: other, asset: Asset.native(), amount: "100" })]);
      await expect(platform.sign(tx)).rejects.toMatchObject({ code: "policy_violation" });
      expect(kms.signCalls).toBe(0);
    });
  });
});
