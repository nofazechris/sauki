import { randomUUID } from "node:crypto";
import type { Transaction } from "@stellar/stellar-sdk";
import { consumePinVerification, PinProofError, type PinVerification } from "@/server/auth/pin-proof";
import { SigningError, type SigningAuthorization, type SigningPurpose } from "@/server/signing/types";
import { transactionHashHex } from "@/server/stellar/network";

const DEFAULT_TTL_MS = 60_000;

interface AuthorizationInput {
  publicKey: string;
  userId: string;
  transaction: Transaction;
  ttlMs?: number;
  now?: number;
}

/**
 * Issued only after the caller has established the right to sign:
 *  - "payment"/"hold": requires a genuine, unused, fresh `PinVerification` for this user, which
 *    this call burns. Moving user funds is impossible without a PIN entered moments ago.
 *  - "provisioning"/"trustline": wallet setup for the user's own key; the signer's operation
 *    policy limits these to createAccount/changeTrust, so they can never move funds.
 *  - "claim": takes money already waiting for the user's own wallet; it can't send any.
 * The authorisation is bound to the exact transaction hash, so it cannot be reused for a
 * different transaction even within its lifetime.
 */
export function issueSigningAuthorization(
  input: AuthorizationInput &
    ({ purpose: "payment" | "hold"; pinVerification: PinVerification } | { purpose: Exclude<SigningPurpose, "payment" | "hold"> }),
): SigningAuthorization {
  const now = input.now ?? Date.now();
  if (input.purpose === "payment" || input.purpose === "hold") {
    try {
      consumePinVerification(input.pinVerification, input.userId, now);
    } catch (err) {
      if (err instanceof PinProofError) throw new SigningError("unauthorized", `Payment signing refused: ${err.code}`);
      throw err;
    }
  }
  const auth = {
    id: randomUUID(),
    purpose: input.purpose,
    publicKey: input.publicKey,
    userId: input.userId,
    transactionHash: transactionHashHex(input.transaction),
    expiresAtMs: now + (input.ttlMs ?? DEFAULT_TTL_MS),
  } as SigningAuthorization;
  issued.add(Object.freeze(auth));
  return auth;
}

/** Authorisations created by `issueSigningAuthorization`; hand-built look-alikes are refused. */
const issued = new WeakSet<object>();

/** Tracks used authorisation ids so each can sign at most once (per process). */
export class AuthorizationLedger {
  private readonly used = new Map<string, number>();

  consume(auth: SigningAuthorization, tx: Transaction, now = Date.now()): void {
    this.prune(now);
    if (typeof auth !== "object" || auth === null || !issued.has(auth)) {
      throw new SigningError("unauthorized", "Signing authorisation was not issued by this server");
    }
    if (auth.expiresAtMs <= now) throw new SigningError("expired", "Signing authorisation has expired");
    if (this.used.has(auth.id)) throw new SigningError("replayed", "Signing authorisation was already used");
    if (transactionHashHex(tx) !== auth.transactionHash) {
      throw new SigningError("hash_mismatch", "Authorisation does not match this transaction");
    }
    this.used.set(auth.id, auth.expiresAtMs);
  }

  private prune(now: number): void {
    for (const [id, exp] of this.used) if (exp <= now) this.used.delete(id);
  }
}
