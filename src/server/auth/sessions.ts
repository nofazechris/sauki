import { and, eq, gt, lt, ne } from "drizzle-orm";
import { isPinHash } from "@/server/auth/pin-hash";
import { consumePinVerification, type PinVerification } from "@/server/auth/pin-proof";
import { users, ussdSessions, type UssdSession } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";

export interface SessionKey {
  /** Gateway adapter name, e.g. "simulator" or a provider id. */
  readonly provider: string;
  /** The gateway's session id. */
  readonly sessionId: string;
}

export type SessionLookup =
  | { readonly status: "active"; readonly session: UssdSession; readonly isNew: boolean }
  | { readonly status: "expired" }
  /** Same session id arrived from a different phone number: never continue it. */
  | { readonly status: "mismatch" };

export type SessionData = Record<string, string | number | boolean | null>;

const FORBIDDEN_KEY = /pin|secret|seed|private|password|passcode|mnemonic|token/i;
/** The one PIN-related value allowed: the Argon2id hash between "create PIN" and "confirm PIN". */
const PENDING_PIN_HASH = "pendingPinHash";

/** Session data must never carry PINs or secrets (PRD §16). Enforced on every write. */
export function assertSafeSessionData(data: SessionData): void {
  for (const [key, value] of Object.entries(data)) {
    if (key === PENDING_PIN_HASH) {
      if (value !== null && !isPinHash(value)) throw new Error("pendingPinHash must be an Argon2id hash");
      continue;
    }
    if (FORBIDDEN_KEY.test(key)) throw new Error(`Session data may not contain '${key}'`);
    if (typeof value === "string" && /^S[A-Z2-7]{55}$/.test(value)) throw new Error("Session data may not contain secrets");
  }
}

/**
 * USSD session state in PostgreSQL, so any server instance can continue a session.
 * Expiry is absolute from the first request, like real USSD sessions (default 180 s).
 */
export class SessionService {
  constructor(
    private readonly db: AppDatabase,
    private readonly ttlSeconds: number,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async startOrResume(key: SessionKey, phoneE164: string, initialState = "START"): Promise<SessionLookup> {
    const now = this.clock();
    const existing = await this.find(key);
    if (existing) return this.classify(existing, phoneE164, now, false);

    const [created] = await this.db
      .insert(ussdSessions)
      .values({
        provider: key.provider,
        sessionId: key.sessionId,
        phoneNumber: phoneE164,
        currentState: initialState,
        sessionData: {},
        expiresAt: new Date(now.getTime() + this.ttlSeconds * 1000),
      })
      .onConflictDoNothing({ target: [ussdSessions.provider, ussdSessions.sessionId] })
      .returning();
    if (created) return { status: "active", session: created, isNew: true };

    const raced = await this.find(key); // parallel first request for the same session
    return raced ? this.classify(raced, phoneE164, now, false) : { status: "expired" };
  }

  /**
   * Moves the menu to `state` with `data` (replaces data). Compare-and-set on the state the
   * caller read, so a duplicated request cannot advance the menu twice. Returns null if the
   * session expired or another request already moved it.
   */
  async update(session: UssdSession, state: string, data: SessionData): Promise<UssdSession | null> {
    assertSafeSessionData(data);
    const [row] = await this.db
      .update(ussdSessions)
      .set({ currentState: state, sessionData: data })
      .where(
        and(
          eq(ussdSessions.id, session.id),
          eq(ussdSessions.currentState, session.currentState),
          gt(ussdSessions.expiresAt, this.clock()),
        ),
      )
      .returning();
    return row ?? null;
  }

  /**
   * Marks the session as logged in. Requires a fresh PIN proof for the user who owns the
   * session's phone number; the proof is burned.
   */
  async authenticate(session: UssdSession, proof: PinVerification): Promise<UssdSession | null> {
    const [owner] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.phoneNumber, session.phoneNumber))
      .limit(1);
    if (!owner) return null;
    consumePinVerification(proof, owner.id, this.clock().getTime());
    const [row] = await this.db
      .update(ussdSessions)
      .set({ userId: owner.id })
      .where(and(eq(ussdSessions.id, session.id), gt(ussdSessions.expiresAt, this.clock())))
      .returning();
    return row ?? null;
  }

  async end(session: UssdSession): Promise<void> {
    await this.db.delete(ussdSessions).where(eq(ussdSessions.id, session.id));
  }

  /** Closes every other session the same user is logged in to, e.g. after a PIN change. */
  async endOthers(session: UssdSession): Promise<void> {
    if (!session.userId) return;
    await this.db.delete(ussdSessions).where(and(eq(ussdSessions.userId, session.userId), ne(ussdSessions.id, session.id)));
  }

  /** Deletes sessions that expired more than `graceSeconds` ago. Returns how many. */
  async purgeExpired(graceSeconds = 300): Promise<number> {
    const cutoff = new Date(this.clock().getTime() - graceSeconds * 1000);
    const rows = await this.db.delete(ussdSessions).where(lt(ussdSessions.expiresAt, cutoff)).returning({ id: ussdSessions.id });
    return rows.length;
  }

  private find(key: SessionKey): Promise<UssdSession | undefined> {
    return this.db
      .select()
      .from(ussdSessions)
      .where(and(eq(ussdSessions.provider, key.provider), eq(ussdSessions.sessionId, key.sessionId)))
      .limit(1)
      .then((r) => r[0]);
  }

  private classify(s: UssdSession, phone: string, now: Date, isNew: boolean): SessionLookup {
    if (s.phoneNumber !== phone) return { status: "mismatch" };
    if (s.expiresAt <= now) return { status: "expired" };
    return { status: "active", session: s, isNew };
  }
}
