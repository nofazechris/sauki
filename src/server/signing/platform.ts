import { Keypair, type FeeBumpTransaction, type Transaction } from "@stellar/stellar-sdk";
import { assertFeeBumpAllowed, assertPlatformOperationsAllowed } from "@/server/signing/policy";
import type { PlatformSigner } from "@/server/signing/types";

/**
 * Signs as the platform funding account (PLATFORM_FUNDING_SECRET). Policy limits it to
 * `createAccount` operations plus paying transaction fees, so it cannot move user funds
 * or act as a shared wallet.
 */
export class EnvPlatformSigner implements PlatformSigner {
  readonly publicKey: string;
  private readonly keypair: Keypair;

  constructor(secret: string) {
    this.keypair = Keypair.fromSecret(secret);
    this.publicKey = this.keypair.publicKey();
  }

  async sign(tx: Transaction): Promise<void> {
    assertPlatformOperationsAllowed(tx, this.publicKey);
    tx.sign(this.keypair);
  }

  async signFeeBump(tx: FeeBumpTransaction): Promise<void> {
    assertFeeBumpAllowed(tx, this.publicKey);
    tx.sign(this.keypair);
  }
}
