import { createPublicKey, randomUUID } from "node:crypto";
import { Keypair, StrKey, type FeeBumpTransaction, type Transaction } from "@stellar/stellar-sdk";
import { and, eq } from "drizzle-orm";
import { kmsSignerKeys, wallets } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";
import { AuthorizationLedger } from "@/server/signing/authorization";
import { assertFeeBumpAllowed, assertPlatformOperationsAllowed, assertUserOperationsAllowed } from "@/server/signing/policy";
import { SigningError, type PlatformSigner, type SigningAuthorization, type WalletSigner } from "@/server/signing/types";

/**
 * Google Cloud KMS signing. Every wallet gets its own Ed25519 key inside Cloud KMS
 * (algorithm EC_SIGN_ED25519). The private key never leaves Google: this process only asks
 * KMS to sign a transaction hash and gets a signature back. Sauki's database stores just the
 * Stellar public key and the KMS key name.
 *
 * KMS is a signing service, not a policy engine, so the same checks as the dev signer run
 * here first: a single-use authorisation bound to this exact transaction, the operation
 * policy for its purpose, and ownership of the key by the authorised user.
 */

export type KmsProtectionLevel = "software" | "hsm";

/** The few Cloud KMS calls Sauki needs. `GoogleKmsApi` is the real one; tests use a fake. */
export interface KmsApi {
  /** Creates an Ed25519 signing key and returns its first key version's resource name. */
  createSigningKey(keyRing: string, keyId: string, protection: KmsProtectionLevel): Promise<string>;
  /** PEM (SubjectPublicKeyInfo) public key of a key version. */
  getPublicKeyPem(keyVersionName: string): Promise<string>;
  /** Raw 64-byte Ed25519 signature of `data` (PureEdDSA: the message itself, not a digest). */
  sign(keyVersionName: string, data: Buffer): Promise<Buffer>;
}

/** Stellar G… address for a KMS Ed25519 public key. */
export function stellarAddressFromPem(pem: string): string {
  const key = createPublicKey(pem);
  if (key.asymmetricKeyType !== "ed25519") {
    throw new SigningError("unsafe_configuration", "KMS key is not an Ed25519 key");
  }
  const jwk = key.export({ format: "jwk" });
  if (typeof jwk.x !== "string") throw new SigningError("unsafe_configuration", "KMS returned an unreadable public key");
  return StrKey.encodeEd25519PublicKey(Buffer.from(jwk.x, "base64url"));
}

/**
 * Signs `tx` with a KMS key and attaches the signature only after checking it really is a
 * valid signature by `publicKey` over this transaction's hash.
 */
async function signWithKms(
  kms: KmsApi,
  keyVersionName: string,
  publicKey: string,
  tx: Transaction | FeeBumpTransaction,
): Promise<void> {
  const hash = Buffer.from(tx.hash());
  const signature = await kms.sign(keyVersionName, hash);
  if (signature.length !== 64 || !Keypair.fromPublicKey(publicKey).verify(hash, signature)) {
    throw new SigningError("key_mismatch", "KMS signature does not verify for this account");
  }
  tx.addSignature(publicKey, signature.toString("base64"));
}

export interface GcpKmsWalletSignerOptions {
  /** projects/<project>/locations/<location>/keyRings/<ring> */
  readonly keyRing: string;
  readonly protection: KmsProtectionLevel;
}

export class GcpKmsWalletSigner implements WalletSigner {
  readonly kind = "gcp-kms";
  readonly productionReady = true;
  private readonly ledger = new AuthorizationLedger();

  constructor(
    private readonly db: AppDatabase,
    private readonly kms: KmsApi,
    private readonly options: GcpKmsWalletSignerOptions,
  ) {}

  async createKey(): Promise<string> {
    const keyId = `sauki-wallet-${randomUUID()}`;
    const keyVersionName = await this.kms.createSigningKey(this.options.keyRing, keyId, this.options.protection);
    const publicKey = stellarAddressFromPem(await this.kms.getPublicKeyPem(keyVersionName));
    await this.db.insert(kmsSignerKeys).values({ publicKey, keyVersionName });
    return publicKey;
  }

  async hasKey(publicKey: string): Promise<boolean> {
    return (await this.keyVersionOf(publicKey)) !== null;
  }

  async sign(tx: Transaction, auth: SigningAuthorization): Promise<void> {
    if (!auth || typeof auth.publicKey !== "string") {
      throw new SigningError("unauthorized", "Signing requires an authorisation");
    }
    assertUserOperationsAllowed(tx, auth.purpose, auth.publicKey);
    this.ledger.consume(auth, tx);

    const owned = await this.db
      .select({ id: wallets.id })
      .from(wallets)
      .where(and(eq(wallets.stellarPublicKey, auth.publicKey), eq(wallets.userId, auth.userId)))
      .limit(1);
    if (owned.length === 0) throw new SigningError("unauthorized", "Key does not belong to this user's wallet");

    const keyVersionName = await this.keyVersionOf(auth.publicKey);
    if (!keyVersionName) throw new SigningError("unknown_key", "No key is held for this account");
    await signWithKms(this.kms, keyVersionName, auth.publicKey, tx);
  }

  private async keyVersionOf(publicKey: string): Promise<string | null> {
    const [row] = await this.db
      .select({ keyVersionName: kmsSignerKeys.keyVersionName })
      .from(kmsSignerKeys)
      .where(eq(kmsSignerKeys.publicKey, publicKey))
      .limit(1);
    return row?.keyVersionName ?? null;
  }
}

/**
 * The platform funding account, held in KMS. Same policy as the environment-key signer:
 * it may only create accounts and pay fees. Before its first signature it checks that the
 * KMS key really is the configured funding account.
 */
export class GcpKmsPlatformSigner implements PlatformSigner {
  private verified: Promise<void> | null = null;

  constructor(
    private readonly kms: KmsApi,
    private readonly keyVersionName: string,
    readonly publicKey: string,
  ) {}

  async sign(tx: Transaction): Promise<void> {
    assertPlatformOperationsAllowed(tx, this.publicKey);
    await this.signVerified(tx);
  }

  async signFeeBump(tx: FeeBumpTransaction): Promise<void> {
    assertFeeBumpAllowed(tx, this.publicKey);
    await this.signVerified(tx);
  }

  private async signVerified(tx: Transaction | FeeBumpTransaction): Promise<void> {
    this.verified ??= this.kms.getPublicKeyPem(this.keyVersionName).then((pem) => {
      if (stellarAddressFromPem(pem) !== this.publicKey) {
        throw new SigningError("unsafe_configuration", "The KMS platform key is not PLATFORM_PUBLIC_KEY");
      }
    });
    try {
      await this.verified;
    } catch (err) {
      this.verified = null; // a network error should not poison every later attempt
      throw err;
    }
    await signWithKms(this.kms, this.keyVersionName, this.publicKey, tx);
  }
}
