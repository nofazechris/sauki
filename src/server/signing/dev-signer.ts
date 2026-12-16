import { Keypair, type Transaction } from "@stellar/stellar-sdk";
import { and, eq } from "drizzle-orm";
import { devSignerKeys, wallets } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";
import { AuthorizationLedger } from "@/server/signing/authorization";
import { decryptSecret, encryptSecret } from "@/server/signing/crypto";
import { assertUserOperationsAllowed } from "@/server/signing/policy";
import { SigningError, type SigningAuthorization, type WalletSigner } from "@/server/signing/types";
import type { StellarNetwork } from "@/server/stellar/network";

/**
 * ⚠️ TESTNET-ONLY DEVELOPMENT SIGNER — NOT PRODUCTION SIGNING INFRASTRUCTURE.
 *
 * Secrets are generated here, encrypted with AES-256-GCM under DEV_SIGNER_MASTER_KEY and
 * stored as ciphertext in `dev_signer_keys`. The master key lives only in the environment.
 * Because ciphertext and the application share one database and one process, this does not
 * meet production custody requirements; replace it with a KMS/HSM-backed `WalletSigner`.
 * The constructor refuses any network other than testnet.
 */
export class DevTestnetSigner implements WalletSigner {
  readonly kind = "dev-testnet";
  readonly productionReady = false;
  private readonly ledger = new AuthorizationLedger();

  constructor(
    private readonly db: AppDatabase,
    private readonly masterKey: Buffer,
    network: StellarNetwork,
  ) {
    if (network !== "testnet") {
      throw new SigningError("unsafe_configuration", "The dev signer may only be used on Stellar Testnet");
    }
    if (masterKey.length !== 32) throw new SigningError("unsafe_configuration", "Dev signer master key must be 32 bytes");
  }

  async createKey(): Promise<string> {
    const kp = Keypair.random();
    const publicKey = kp.publicKey();
    await this.db.insert(devSignerKeys).values({
      publicKey,
      encryptedSecret: encryptSecret(kp.secret(), this.masterKey, publicKey),
    });
    return publicKey;
  }

  async hasKey(publicKey: string): Promise<boolean> {
    const rows = await this.db
      .select({ publicKey: devSignerKeys.publicKey })
      .from(devSignerKeys)
      .where(eq(devSignerKeys.publicKey, publicKey))
      .limit(1);
    return rows.length > 0;
  }

  async sign(tx: Transaction, auth: SigningAuthorization): Promise<void> {
    if (!auth || typeof auth.publicKey !== "string") {
      throw new SigningError("unauthorized", "Signing requires an authorisation");
    }
    assertUserOperationsAllowed(tx, auth.purpose, auth.publicKey);
    this.ledger.consume(auth, tx);

    // The key must be the wallet of the user the authorisation was issued for.
    const owned = await this.db
      .select({ id: wallets.id })
      .from(wallets)
      .where(and(eq(wallets.stellarPublicKey, auth.publicKey), eq(wallets.userId, auth.userId)))
      .limit(1);
    if (owned.length === 0) throw new SigningError("unauthorized", "Key does not belong to this user's wallet");

    const [row] = await this.db
      .select({ encryptedSecret: devSignerKeys.encryptedSecret })
      .from(devSignerKeys)
      .where(eq(devSignerKeys.publicKey, auth.publicKey))
      .limit(1);
    if (!row) throw new SigningError("unknown_key", "No key is held for this account");

    const kp = Keypair.fromSecret(decryptSecret(row.encryptedSecret, this.masterKey, auth.publicKey));
    if (kp.publicKey() !== auth.publicKey) throw new SigningError("key_mismatch", "Stored key does not match account");
    tx.sign(kp);
  }
}
