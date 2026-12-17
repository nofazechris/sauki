import "server-only";
import type { AppConfig } from "@/server/config/env";
import { getSecrets } from "@/server/config/secrets";
import type { AppDatabase } from "@/server/db/types";
import { DevTestnetSigner } from "@/server/signing/dev-signer";
import { GcpKmsPlatformSigner, GcpKmsWalletSigner } from "@/server/signing/gcp-kms";
import { GoogleKmsApi } from "@/server/signing/gcp-kms-client";
import { EnvPlatformSigner } from "@/server/signing/platform";
import { ServerEncryptedSigner } from "@/server/signing/server-encrypted-signer";
import { SigningError, type PlatformSigner, type WalletSigner } from "@/server/signing/types";

export { issueSigningAuthorization } from "@/server/signing/authorization";
export type { PlatformSigner, SigningAuthorization, SigningPurpose, WalletSigner } from "@/server/signing/types";
export { SigningError } from "@/server/signing/types";

export interface Signers {
  readonly wallet: WalletSigner;
  readonly platform: PlatformSigner;
}

/**
 * The only place signers are constructed. Refuses unsafe combinations (env validation
 * already does, this is defence in depth) and logs loudly when a non-production signer runs.
 */
export function createSigners(db: AppDatabase, config: AppConfig): Signers {
  const secrets = getSecrets();
  let kmsApi: GoogleKmsApi | null = null;
  const kms = () => (kmsApi ??= new GoogleKmsApi(secrets.gcpCredentialsJson));

  const platform: PlatformSigner = config.kms.platform
    ? new GcpKmsPlatformSigner(kms(), config.kms.platform.keyVersionName, config.kms.platform.publicKey)
    : secrets.platformFundingSecret
      ? new EnvPlatformSigner(secrets.platformFundingSecret)
      : (() => {
          throw new SigningError("unsafe_configuration", "No funding account signer is configured");
        })();
  if (config.stellar.network === "public" && !config.kms.platform) {
    const serverBeta = config.signerProvider === "server-encrypted" && config.mainnetKeyRiskAccepted;
    if (!serverBeta) {
      throw new SigningError("unsafe_configuration", "On mainnet the funding account must be held in Cloud KMS");
    }
  }

  switch (config.signerProvider) {
    case "dev-testnet": {
      if (!secrets.devSignerMasterKey) {
        throw new SigningError("unsafe_configuration", "DEV_SIGNER_MASTER_KEY is not set");
      }
      const wallet = new DevTestnetSigner(db, secrets.devSignerMasterKey, config.stellar.network);
      console.warn("[signing] Using the Testnet-only development signer. Not for production use.");
      return { wallet, platform };
    }
    case "server-encrypted": {
      if (!secrets.serverSignerMasterKey) {
        throw new SigningError("unsafe_configuration", "SERVER_SIGNER_MASTER_KEY is not set");
      }
      const wallet = new ServerEncryptedSigner(db, secrets.serverSignerMasterKey, config.stellar.network, {
        mainnetRiskAccepted: config.mainnetKeyRiskAccepted,
      });
      console.warn(
        `[signing] Wallet keys are encrypted on this server (${config.stellar.network}). ` +
          "Closed-beta setup with capped limits; not KMS custody.",
      );
      return { wallet, platform };
    }
    case "gcp-kms": {
      if (!config.kms.keyRing) throw new SigningError("unsafe_configuration", "GCP_KMS_KEY_RING is not set");
      const wallet = new GcpKmsWalletSigner(db, kms(), { keyRing: config.kms.keyRing, protection: config.kms.protection });
      return { wallet, platform };
    }
  }
}
