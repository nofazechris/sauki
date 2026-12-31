import { recordAuditEvent } from "@/server/audit/audit";
import type { PinVerification } from "@/server/auth/pin-proof";

// Type only: code outside auth may name a proof, but only PinService can mint one.
export type { PinVerification };
import type { PinCheck, PinService } from "@/server/auth/pin-service";
import type { SessionService } from "@/server/auth/sessions";
import type { UssdSession } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";
import type { UserRepository } from "@/server/users/user-repository";

export type LoginResult =
  | { readonly ok: true; readonly session: UssdSession; readonly userId: string }
  | { readonly ok: false; readonly reason: "not_registered" | "session_expired" | "account_unavailable" }
  | { readonly ok: false; readonly reason: "incorrect_pin"; readonly attemptsRemaining: number }
  | { readonly ok: false; readonly reason: "locked"; readonly lockedUntil: Date };

export type TransactionPinResult =
  | { readonly ok: true; readonly proof: PinVerification }
  | Exclude<LoginResult, { ok: true }>;

export type ChangePinResult = { readonly ok: true } | { readonly ok: false; readonly reason: "same_pin" } | Exclude<LoginResult, { ok: true }>;

/**
 * Login and transaction PIN checks (PRD §6.3, §13). The phone number always comes from the
 * USSD session (i.e. the gateway), never from user input, so possessing a number alone is
 * not enough: the PIN is always required.
 */
export class AuthService {
  constructor(
    private readonly db: AppDatabase,
    private readonly users: UserRepository,
    private readonly pins: PinService,
    private readonly sessions: SessionService,
  ) {}

  async login(session: UssdSession, pin: string): Promise<LoginResult> {
    const user = await this.users.findByPhone(session.phoneNumber);
    if (!user) return { ok: false, reason: "not_registered" };

    const check = await this.pins.verifyUserPin(user.id, pin);
    if (!check.ok) return failure(check);

    const authed = await this.sessions.authenticate(session, check.proof);
    if (!authed) return { ok: false, reason: "session_expired" };
    await recordAuditEvent(this.db, { userId: user.id, eventType: "auth.login", metadata: { provider: session.provider } });
    return { ok: true, session: authed, userId: user.id };
  }

  /**
   * PIN entry on a payment summary screen. Returns a single-use proof that the payment
   * service passes to `issueSigningAuthorization`. The session must already be logged in.
   */
  async verifyTransactionPin(session: UssdSession, pin: string): Promise<TransactionPinResult> {
    if (!session.userId) return { ok: false, reason: "session_expired" };
    const check = await this.pins.verifyUserPin(session.userId, pin);
    return check.ok ? { ok: true, proof: check.proof } : failure(check);
  }

  /**
   * Last step of "Change PIN": the current PIN is checked, with the usual attempt limits, at the
   * moment the new one is saved. Any other open session of this user is closed.
   */
  async changePin(session: UssdSession, currentPin: string, newPinHash: string): Promise<ChangePinResult> {
    if (!session.userId) return { ok: false, reason: "session_expired" };
    const check = await this.pins.verifyUserPin(session.userId, currentPin);
    if (!check.ok) return failure(check);
    if (await this.pins.confirmsHash(newPinHash, currentPin)) return { ok: false, reason: "same_pin" };
    await this.pins.changePin(session.userId, check.proof, newPinHash);
    await this.sessions.endOthers(session);
    return { ok: true };
  }
}

function failure(check: Exclude<PinCheck, { ok: true }>): Exclude<LoginResult, { ok: true }> {
  switch (check.reason) {
    case "incorrect":
      return { ok: false, reason: "incorrect_pin", attemptsRemaining: check.attemptsRemaining };
    case "locked":
      return { ok: false, reason: "locked", lockedUntil: check.lockedUntil };
    case "account_unavailable":
      return { ok: false, reason: "account_unavailable" };
  }
}
