import type { FeeBumpTransaction, Transaction } from "@stellar/stellar-sdk";
import { SigningError, type SigningPurpose } from "@/server/signing/types";
import { MAX_FEE_PER_OPERATION } from "@/server/stellar/network";

type OperationRecord = Transaction["operations"][number];

/** The account an operation acts for: its own source, else the transaction source. */
function opSource(op: OperationRecord, tx: Transaction): string {
  return op.source ?? tx.source;
}

/**
 * What a user key may sign for each purpose. Any operation the user key acts for must be
 * allowed; operations by other accounts (e.g. the platform's createAccount) are checked by
 * their own signer.
 */
export function assertUserOperationsAllowed(tx: Transaction, purpose: SigningPurpose, publicKey: string): void {
  if (tx.operations.length === 0) throw new SigningError("policy_violation", "Transaction has no operations");
  if (purpose === "hold") return assertHoldAllowed(tx, publicKey);

  for (const op of tx.operations) {
    const actsForUser = opSource(op, tx) === publicKey;
    const ok =
      purpose === "provisioning"
        ? (op.type === "createAccount" && op.destination === publicKey && !actsForUser) ||
          (op.type === "changeTrust" && actsForUser)
        : purpose === "trustline"
          ? op.type === "changeTrust" && actsForUser
          : purpose === "claim"
            ? op.type === "claimClaimableBalance" && actsForUser
            : op.type === "payment" && actsForUser;
    if (!ok) {
      throw new SigningError("policy_violation", `Operation '${op.type}' is not allowed for purpose '${purpose}'`);
    }
  }
}

/**
 * Setting money aside is always the same three operations: a sponsor offers the reserve, the
 * user puts the money aside, and the offer ends. The user must be able to take it back.
 */
function assertHoldAllowed(tx: Transaction, publicKey: string): void {
  const [begin, create, end] = tx.operations;
  const ok =
    tx.operations.length === 3 &&
    begin?.type === "beginSponsoringFutureReserves" &&
    begin.sponsoredId === publicKey &&
    opSource(begin, tx) !== publicKey &&
    create?.type === "createClaimableBalance" &&
    opSource(create, tx) === publicKey &&
    create.claimants.length === 2 &&
    create.claimants.some((c) => c.destination === publicKey) &&
    end?.type === "endSponsoringFutureReserves" &&
    opSource(end, tx) === publicKey;
  if (!ok) throw new SigningError("policy_violation", "Not a payment set aside for a new number");
}

/**
 * The platform funding account may only create accounts, pay fees and lend the reserve for a
 * payment that is waiting for its recipient. It never sends payments, so it cannot be used as a
 * shared wallet for user balances.
 */
export function assertPlatformOperationsAllowed(tx: Transaction, platformKey: string): void {
  for (const op of tx.operations) {
    if (opSource(op, tx) !== platformKey) continue;
    if (op.type === "beginSponsoringFutureReserves") {
      assertHoldAllowed(tx, op.sponsoredId);
    } else if (op.type !== "createAccount") {
      throw new SigningError("policy_violation", `Platform account may not perform '${op.type}'`);
    }
  }
}

/**
 * The funding account may pay the fee of a user's transaction, up to a fixed cap, and nothing
 * more: the wrapped transaction must be the user's own, and must pass the same platform policy.
 */
export function assertFeeBumpAllowed(bump: FeeBumpTransaction, platformKey: string): void {
  const inner = bump.innerTransaction;
  if (bump.feeSource !== platformKey) {
    throw new SigningError("policy_violation", "Platform account may only pay fees as itself");
  }
  if (inner.source === platformKey || inner.signatures.length === 0) {
    throw new SigningError("policy_violation", "Only a transaction signed by its user can have its fee paid");
  }
  // A fee-bump counts as one extra operation.
  if (BigInt(bump.fee) > MAX_FEE_PER_OPERATION * BigInt(inner.operations.length + 1)) {
    throw new SigningError("policy_violation", "Fee is above the cap");
  }
  assertPlatformOperationsAllowed(inner, platformKey);
}
