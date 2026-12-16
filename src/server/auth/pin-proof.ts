/**
 * Proof that a user's PIN was just verified server-side.
 *
 * Only `PinService` can mint one (ESLint restricts `mintPinVerification` to the auth module).
 * Genuine proofs are tracked in a module-private WeakSet, so an object literal with the same
 * shape is rejected. Each proof is single-use and expires quickly, so every outgoing payment
 * needs its own PIN entry (PRD §13.1).
 */
declare const brand: unique symbol;

export interface PinVerification {
  readonly [brand]: true;
  readonly userId: string;
  readonly verifiedAtMs: number;
}

export const PIN_PROOF_MAX_AGE_MS = 120_000;

const genuine = new WeakSet<object>();
const consumed = new WeakSet<object>();

export class PinProofError extends Error {
  constructor(public readonly code: "not_genuine" | "wrong_user" | "expired" | "already_used") {
    super(`PIN verification rejected: ${code}`);
    this.name = "PinProofError";
  }
}

/** @internal Called only by PinService after a successful hash comparison. */
export function mintPinVerification(userId: string, nowMs: number): PinVerification {
  const proof = Object.freeze({ userId, verifiedAtMs: nowMs }) as PinVerification;
  genuine.add(proof);
  return proof;
}

/** Validates and burns a proof. Throws `PinProofError` unless it is genuine, fresh, unused and for `userId`. */
export function consumePinVerification(proof: PinVerification, userId: string, nowMs = Date.now()): void {
  if (typeof proof !== "object" || proof === null || !genuine.has(proof)) throw new PinProofError("not_genuine");
  if (consumed.has(proof)) throw new PinProofError("already_used");
  if (proof.userId !== userId) throw new PinProofError("wrong_user");
  if (nowMs - proof.verifiedAtMs > PIN_PROOF_MAX_AGE_MS || nowMs < proof.verifiedAtMs) throw new PinProofError("expired");
  consumed.add(proof);
}
