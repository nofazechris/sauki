import { and, eq, isNull, lte, or, sql } from "drizzle-orm";
import { recordAuditEvent } from "@/server/audit/audit";
import { decoyHash, hashPin, isPinHash, verifyPinHash } from "@/server/auth/pin-hash";
import { checkPinPolicy, type PinPolicy, type PinPolicyError } from "@/server/auth/pin-policy";
import { consumePinVerification, mintPinVerification, type PinVerification } from "@/server/auth/pin-proof";
import { users } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";

export interface PinServiceOptions extends PinPolicy {
  readonly maxAttempts: number;
  readonly lockoutMinutes: number;
}

export type PinCheck =
  | { readonly ok: true; readonly proof: PinVerification }
  | { readonly ok: false; readonly reason: "incorrect"; readonly attemptsRemaining: number }
  | { readonly ok: false; readonly reason: "locked"; readonly lockedUntil: Date }
  | { readonly ok: false; readonly reason: "account_unavailable" };

/**
 * PIN creation and verification (PRD §13). PINs are only ever held in memory for the
 * duration of a call; only Argon2id hashes are stored, and nothing PIN-related is logged.
 */
export class PinService {
  constructor(
    private readonly db: AppDatabase,
    private readonly options: PinServiceOptions,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  /** Validates a new PIN against policy and returns its Argon2id hash. */
  async createPinHash(pin: string): Promise<{ ok: true; pinHash: string } | { ok: false; error: PinPolicyError }> {
    const policy = checkPinPolicy(pin, this.options);
    if (!policy.ok) return policy;
    return { ok: true, pinHash: await hashPin(pin) };
  }

  /** For the "re-enter your PIN" step: compares against the hash from `createPinHash`. */
  async confirmsHash(pinHash: string, pin: string): Promise<boolean> {
    return isPinHash(pinHash) && verifyPinHash(pinHash, pin);
  }

  /**
   * Verifies a registered user's PIN with attempt limits. After `maxAttempts` consecutive
   * failures the account locks for `lockoutMinutes`; while locked even the correct PIN is
   * refused. Counting is a single atomic UPDATE, so parallel guesses cannot exceed the limit.
   */
  async verifyUserPin(userId: string, pin: string): Promise<PinCheck> {
    const now = this.clock();
    const [user] = await this.db
      .select({ pinHash: users.pinHash, status: users.accountStatus, lockedUntil: users.lockedUntil })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!user) {
      await verifyPinHash(await decoyHash(), pin); // equalise timing
      return { ok: false, reason: "account_unavailable" };
    }
    if (user.status === "suspended") return { ok: false, reason: "account_unavailable" };
    if (user.lockedUntil && user.lockedUntil > now) return { ok: false, reason: "locked", lockedUntil: user.lockedUntil };

    if (await verifyPinHash(user.pinHash, pin)) {
      // Only reset if not locked in the meantime by a parallel failed attempt.
      const reset = await this.db
        .update(users)
        .set({ failedPinAttempts: 0, lockedUntil: null })
        .where(and(eq(users.id, userId), or(isNull(users.lockedUntil), lte(users.lockedUntil, now))))
        .returning({ id: users.id });
      if (reset.length === 0) return this.lockedResult(userId);
      return { ok: true, proof: mintPinVerification(userId, now.getTime()) };
    }
    return this.recordFailure(userId, now);
  }

  /**
   * Replaces a user's PIN. Needs a fresh proof that they just entered the current one, which is
   * used up, and a hash from `createPinHash`, so the PIN rules were already applied.
   */
  async changePin(userId: string, currentPin: PinVerification, newPinHash: string): Promise<void> {
    if (!isPinHash(newPinHash)) throw new Error("changePin() requires an Argon2id hash from createPinHash");
    consumePinVerification(currentPin, userId, this.clock().getTime());
    await this.db.update(users).set({ pinHash: newPinHash }).where(eq(users.id, userId));
    await recordAuditEvent(this.db, { userId, eventType: "auth.pin_changed", metadata: {} });
  }

  private async recordFailure(userId: string, now: Date): Promise<PinCheck> {
    const { maxAttempts, lockoutMinutes } = this.options;
    const lockUntil = new Date(now.getTime() + lockoutMinutes * 60_000);
    // A lock that has expired starts a fresh count.
    const nextCount = sql`(CASE WHEN ${users.lockedUntil} IS NOT NULL AND ${users.lockedUntil} <= ${now} THEN 1 ELSE ${users.failedPinAttempts} + 1 END)`;

    const [row] = await this.db
      .update(users)
      .set({
        failedPinAttempts: nextCount,
        lockedUntil: sql`(CASE WHEN ${nextCount} >= ${maxAttempts} THEN ${lockUntil}::timestamptz ELSE NULL END)`,
      })
      .where(and(eq(users.id, userId), or(isNull(users.lockedUntil), lte(users.lockedUntil, now))))
      .returning({ attempts: users.failedPinAttempts, lockedUntil: users.lockedUntil });

    if (!row) return this.lockedResult(userId); // locked by a parallel request

    if (row.lockedUntil) {
      await recordAuditEvent(this.db, { userId, eventType: "auth.locked", metadata: { lockedUntil: row.lockedUntil.toISOString() } });
      return { ok: false, reason: "locked", lockedUntil: row.lockedUntil };
    }
    await recordAuditEvent(this.db, { userId, eventType: "auth.pin_failed", metadata: { attempt: row.attempts } });
    return { ok: false, reason: "incorrect", attemptsRemaining: Math.max(0, maxAttempts - row.attempts) };
  }

  private async lockedResult(userId: string): Promise<PinCheck> {
    const [u] = await this.db.select({ lockedUntil: users.lockedUntil }).from(users).where(eq(users.id, userId));
    return u?.lockedUntil
      ? { ok: false, reason: "locked", lockedUntil: u.lockedUntil }
      : { ok: false, reason: "account_unavailable" };
  }
}
