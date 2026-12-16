import type { Transaction } from "@stellar/stellar-sdk";
import { SigningError, type SigningPurpose } from "@/server/signing/types";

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

  for (const op of tx.operations) {
    const actsForUser = opSource(op, tx) === publicKey;
    const ok =
      purpose === "provisioning"
        ? (op.type === "createAccount" && op.destination === publicKey && !actsForUser) ||
          (op.type === "changeTrust" && actsForUser)
        : purpose === "trustline"
          ? op.type === "changeTrust" && actsForUser
          : op.type === "payment" && actsForUser;
    if (!ok) {
      throw new SigningError("policy_violation", `Operation '${op.type}' is not allowed for purpose '${purpose}'`);
    }
  }
}

/**
 * The platform funding account may only create accounts and pay fees. It never sends
 * payments, so it cannot be used as a shared wallet for user balances.
 */
export function assertPlatformOperationsAllowed(tx: Transaction, platformKey: string): void {
  for (const op of tx.operations) {
    if (opSource(op, tx) !== platformKey) continue;
    if (op.type !== "createAccount") {
      throw new SigningError("policy_violation", `Platform account may not perform '${op.type}'`);
    }
  }
}
