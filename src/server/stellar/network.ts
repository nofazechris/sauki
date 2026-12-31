import { Asset, Networks, type FeeBumpTransaction, type Transaction } from "@stellar/stellar-sdk";

/** Hex transaction hash, as shown on Horizon and block explorers. */
export function transactionHashHex(tx: Transaction | FeeBumpTransaction): string {
  return Buffer.from(tx.hash()).toString("hex");
}

export type StellarNetwork = "testnet" | "public";

export interface AssetConfig {
  readonly code: string;
  readonly issuer: string;
}

export interface StellarNetworkConfig {
  readonly network: StellarNetwork;
  readonly horizonUrl: string;
  readonly networkPassphrase: string;
  /** Friendbot only exists on Testnet. */
  readonly friendbotUrl: string | null;
  readonly usdc: AssetConfig;
}

/**
 * Circle's official USDC issuers. Assets are always identified by code AND issuer,
 * never by ticker alone (PRD §8.4).
 */
/**
 * The most Sauki offers per operation, in stroops (0.005 XLM). Stellar charges the going rate,
 * normally 100 stroops, so a generous cap costs nothing extra but still gets through when the
 * network is busy.
 */
export const MAX_FEE_PER_OPERATION = 50_000n;

export const USDC_ISSUERS: Record<StellarNetwork, string> = {
  testnet: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
  public: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
};

const DEFAULTS: Record<StellarNetwork, Omit<StellarNetworkConfig, "usdc">> = {
  testnet: {
    network: "testnet",
    horizonUrl: "https://horizon-testnet.stellar.org",
    networkPassphrase: Networks.TESTNET,
    friendbotUrl: "https://friendbot.stellar.org",
  },
  public: {
    network: "public",
    horizonUrl: "https://horizon.stellar.org",
    networkPassphrase: Networks.PUBLIC,
    friendbotUrl: null,
  },
};

export function resolveNetworkConfig(
  network: StellarNetwork,
  overrides: { horizonUrl?: string | undefined; usdcCode?: string | undefined; usdcIssuer?: string | undefined } = {},
): StellarNetworkConfig {
  const base = DEFAULTS[network];
  return {
    ...base,
    horizonUrl: overrides.horizonUrl ?? base.horizonUrl,
    usdc: {
      code: overrides.usdcCode ?? "USDC",
      issuer: overrides.usdcIssuer ?? USDC_ISSUERS[network],
    },
  };
}

export type SupportedAssetCode = "XLM" | "USDC";

export function toStellarAsset(code: SupportedAssetCode, net: StellarNetworkConfig): Asset {
  return code === "XLM" ? Asset.native() : new Asset(net.usdc.code, net.usdc.issuer);
}

/** Minimum XLM an account must hold: (2 + subentries) × base reserve. */
export const BASE_RESERVE_XLM = 0.5;
export function minimumBalanceXlm(subentryCount: number): number {
  return (2 + subentryCount) * BASE_RESERVE_XLM;
}
