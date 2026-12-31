import type { FeeBumpTransaction, Transaction } from "@stellar/stellar-sdk";

/**
 * Why a user key is being used. The signer checks the transaction's operations against
 * the purpose, so a provisioning authorisation cannot be used to sign a payment.
 */
export type SigningPurpose =
  | "provisioning"
  | "trustline"
  | "payment"
  /** Set a payment aside for a number that isn't on Sauki yet. Moves money, so it needs a PIN. */
  | "hold"
  /** Take money that is waiting on Stellar into this wallet. Can only add to it. */
  | "claim";

declare const authorizationBrand: unique symbol;

/**
 * Proof that signing was authorised for ONE specific transaction (bound by hash), ONE key,
 * for a short time, and once only. Created only by `issueSigningAuthorization`.
 */
export interface SigningAuthorization {
  readonly [authorizationBrand]: true;
  readonly id: string;
  readonly purpose: SigningPurpose;
  readonly publicKey: string;
  readonly userId: string;
  readonly transactionHash: string;
  readonly expiresAtMs: number;
}

/** Signs with per-user wallet keys. Implementations keep key material out of app code. */
export interface WalletSigner {
  readonly kind: string;
  /** false for anything that must never touch mainnet funds. */
  readonly productionReady: boolean;
  /** Generates a new keypair inside the signer and returns only the public key. */
  createKey(): Promise<string>;
  hasKey(publicKey: string): Promise<boolean>;
  /** Adds the signature for `auth.publicKey` to `tx` in place. */
  sign(tx: Transaction, auth: SigningAuthorization): Promise<void>;
}

/** Signs as the platform funding account. Only for account creation, fees and sponsored reserves. */
export interface PlatformSigner {
  readonly publicKey: string;
  sign(tx: Transaction): Promise<void>;
  /** Pays the network fee of a transaction a user has already signed. */
  signFeeBump(tx: FeeBumpTransaction): Promise<void>;
}

export class SigningError extends Error {
  constructor(
    public readonly code:
      | "unauthorized"
      | "expired"
      | "replayed"
      | "hash_mismatch"
      | "key_mismatch"
      | "unknown_key"
      | "policy_violation"
      | "unsafe_configuration",
    message: string,
  ) {
    super(message);
    this.name = "SigningError";
  }
}
