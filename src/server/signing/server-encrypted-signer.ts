import { MAINNET_RISK_PHRASE } from "@/server/config/env";
import { serverSignerKeys } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";
import { EncryptedKeySigner } from "@/server/signing/encrypted-signer";
import { SigningError, type WalletSigner } from "@/server/signing/types";
import type { StellarNetwork } from "@/server/stellar/network";

export { MAINNET_RISK_PHRASE };


/**
 * ⚠️ SERVER-ENCRYPTED SIGNER — a deliberate, limited choice for a small mainnet closed beta,
 * NOT equivalent to KMS/HSM custody.
 *
 * Same design as the dev signer (AES-256-GCM ciphertext in Postgres, master key only in the
 * environment), with a separate table and master key. Its risk: anyone who obtains both the
 * database and SERVER_SIGNER_MASTER_KEY can sign for every wallet. It therefore only runs on
 * mainnet when the operator has written the risk acceptance, and config parsing then also
 * requires invite-only registration and capped send limits. Move to the Google Cloud KMS
 * signer before opening up.
 */
export class ServerEncryptedSigner extends EncryptedKeySigner implements WalletSigner {
  readonly kind = "server-encrypted";
  readonly productionReady = false;

  constructor(db: AppDatabase, masterKey: Buffer, network: StellarNetwork, opts: { mainnetRiskAccepted: boolean }) {
    if (network === "public" && !opts.mainnetRiskAccepted) {
      throw new SigningError(
        "unsafe_configuration",
        `The server-encrypted signer needs MAINNET_KEY_RISK_ACCEPTED=${MAINNET_RISK_PHRASE} on mainnet`,
      );
    }
    super(db, masterKey, serverSignerKeys);
  }
}
