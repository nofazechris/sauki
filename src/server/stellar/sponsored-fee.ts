import { TransactionBuilder, type FeeBumpTransaction, type Transaction } from "@stellar/stellar-sdk";
import type { PlatformSigner } from "@/server/signing/types";
import { MAX_FEE_PER_OPERATION } from "@/server/stellar/network";

/** What the user's own transaction offers. Never charged: the fee-bump wrapped around it pays. */
export const SPONSORED_INNER_FEE = "100";

/**
 * Wraps a transaction the user's key has already signed in a fee-bump transaction paid by the
 * funding account, so users never need XLM to send dollars. The wrapper can't change what the
 * user signed: Stellar checks the inner transaction's own signatures and sequence number.
 */
export async function sponsorFee(platformSigner: PlatformSigner, inner: Transaction): Promise<FeeBumpTransaction> {
  const bump = TransactionBuilder.buildFeeBumpTransaction(
    platformSigner.publicKey,
    MAX_FEE_PER_OPERATION.toString(),
    inner,
    inner.networkPassphrase,
  );
  await platformSigner.signFeeBump(bump);
  return bump;
}
