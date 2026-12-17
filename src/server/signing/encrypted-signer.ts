import { Keypair, type Transaction } from "@stellar/stellar-sdk";
import { and, eq } from "drizzle-orm";
import { wallets, type EncryptedKeyTable } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";
import { AuthorizationLedger } from "@/server/signing/authorization";
import { decryptSecret, encryptSecret } from "@/server/signing/crypto";
import { assertUserOperationsAllowed } from "@/server/signing/policy";
import { SigningError, type SigningAuthorization } from "@/server/signing/types";

/**
 * Shared implementation for signers that keep wallet keys AES-256-GCM encrypted in
 * PostgreSQL under a master key that lives only in the environment. Subclasses decide
 * where it may run. Each key is bound to its public key (AEAD associated data), so a
 * ciphertext copied to another row will not decrypt.
 */
export abstract class EncryptedKeySigner {
  private readonly ledger = new AuthorizationLedger();

  protected constructor(
    private readonly db: AppDatabase,
    private readonly masterKey: Buffer,
    private readonly table: EncryptedKeyTable,
  ) {
    if (masterKey.length !== 32) throw new SigningError("unsafe_configuration", "Signer master key must be 32 bytes");
  }

  async createKey(): Promise<string> {
    const kp = Keypair.random();
    const publicKey = kp.publicKey();
    await this.db.insert(this.table).values({
      publicKey,
      encryptedSecret: encryptSecret(kp.secret(), this.masterKey, publicKey),
    });
    return publicKey;
  }

  async hasKey(publicKey: string): Promise<boolean> {
    const rows = await this.db
      .select({ publicKey: this.table.publicKey })
      .from(this.table)
      .where(eq(this.table.publicKey, publicKey))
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
      .select({ encryptedSecret: this.table.encryptedSecret })
      .from(this.table)
      .where(eq(this.table.publicKey, auth.publicKey))
      .limit(1);
    if (!row) throw new SigningError("unknown_key", "No key is held for this account");

    const kp = Keypair.fromSecret(decryptSecret(row.encryptedSecret, this.masterKey, auth.publicKey));
    if (kp.publicKey() !== auth.publicKey) throw new SigningError("key_mismatch", "Stored key does not match account");
    tx.sign(kp);
  }
}
