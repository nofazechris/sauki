import { devSignerKeys } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";
import { EncryptedKeySigner } from "@/server/signing/encrypted-signer";
import { SigningError, type WalletSigner } from "@/server/signing/types";
import type { StellarNetwork } from "@/server/stellar/network";

/**
 * ⚠️ TESTNET-ONLY DEVELOPMENT SIGNER — NOT PRODUCTION SIGNING INFRASTRUCTURE.
 *
 * Secrets are generated here, encrypted with AES-256-GCM under DEV_SIGNER_MASTER_KEY and
 * stored as ciphertext in `dev_signer_keys`. The master key lives only in the environment.
 * The constructor refuses any network other than testnet.
 */
export class DevTestnetSigner extends EncryptedKeySigner implements WalletSigner {
  readonly kind = "dev-testnet";
  readonly productionReady = false;

  constructor(db: AppDatabase, masterKey: Buffer, network: StellarNetwork) {
    if (network !== "testnet") {
      throw new SigningError("unsafe_configuration", "The dev signer may only be used on Stellar Testnet");
    }
    super(db, masterKey, devSignerKeys);
  }
}
