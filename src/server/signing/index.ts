import "server-only";
import type { AppConfig } from "@/server/config/env";
import { getSecrets } from "@/server/config/secrets";
import type { AppDatabase } from "@/server/db/types";
import { DevTestnetSigner } from "@/server/signing/dev-signer";
import { EnvPlatformSigner } from "@/server/signing/platform";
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
  switch (config.signerProvider) {
    case "dev-testnet": {
      if (!secrets.devSignerMasterKey) {
        throw new SigningError("unsafe_configuration", "DEV_SIGNER_MASTER_KEY is not set");
      }
      const wallet = new DevTestnetSigner(db, secrets.devSignerMasterKey, config.stellar.network);
      console.warn("[signing] Using the Testnet-only development signer. Not for production use.");
      return { wallet, platform: new EnvPlatformSigner(secrets.platformFundingSecret) };
    }
  }
}
