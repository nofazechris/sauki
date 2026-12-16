import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AuthService } from "@/server/auth/auth-service";
import { hashPin } from "@/server/auth/pin-hash";
import type { PinVerification } from "@/server/auth/pin-proof";
import { PinService } from "@/server/auth/pin-service";
import { assertSafeSessionData, SessionService } from "@/server/auth/sessions";
import { auditEvents, ussdSessions } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";
import { UserRepository } from "@/server/users/user-repository";
import { createTestDb, insertUser, TEST_PIN } from "./support/db";

const PHONE = "+2348031234567";
const key = (sessionId: string) => ({ provider: "simulator", sessionId });

describe("USSD sessions and login", () => {
  let db: AppDatabase;
  let close: () => Promise<void>;
  let now: Date;
  let sessions: SessionService;
  let pins: PinService;
  let auth: AuthService;

  beforeEach(async () => {
    ({ db, close } = await createTestDb());
    now = new Date("2026-12-16T10:00:00Z");
    const clock = () => now;
    sessions = new SessionService(db, 180, clock);
    pins = new PinService(db, { minLength: 4, maxLength: 6, maxAttempts: 3, lockoutMinutes: 30 }, clock);
    auth = new AuthService(db, new UserRepository(db), pins, sessions);
  });
  afterEach(() => close());

  async function active(sessionId: string, phone = PHONE) {
    const r = await sessions.startOrResume(key(sessionId), phone);
    if (r.status !== "active") throw new Error(`session ${r.status}`);
    return r.session;
  }

  describe("SessionService", () => {
    it("creates a session on the first request and resumes it on the next", async () => {
      const first = await sessions.startOrResume(key("s1"), PHONE);
      expect(first).toMatchObject({ status: "active", isNew: true });
      const second = await sessions.startOrResume(key("s1"), PHONE);
      expect(second).toMatchObject({ status: "active", isNew: false });
    });

    it("expires sessions after the TTL, measured from the first request", async () => {
      const s = await active("s1");
      now = new Date("2026-12-16T10:02:00Z");
      expect(await sessions.update(s, "MAIN_MENU", {})).not.toBeNull();
      now = new Date("2026-12-16T10:03:01Z");
      expect(await sessions.startOrResume(key("s1"), PHONE)).toEqual({ status: "expired" });
      expect(await sessions.update(s, "MAIN_MENU", {})).toBeNull();
    });

    it("never continues a session id from a different phone number", async () => {
      await active("s1");
      expect(await sessions.startOrResume(key("s1"), "+2348099999999")).toEqual({ status: "mismatch" });
    });

    it("scopes session ids per provider", async () => {
      await active("s1");
      const other = await sessions.startOrResume({ provider: "gateway-x", sessionId: "s1" }, PHONE);
      expect(other).toMatchObject({ status: "active", isNew: true });
    });

    it("refuses PINs and secrets in session data, allowing only an Argon2id pending-PIN hash", async () => {
      const s = await active("s1");
      await expect(sessions.update(s, "X", { pin: "2580" })).rejects.toThrow(/pin/);
      await expect(sessions.update(s, "X", { newPin: "2580" })).rejects.toThrow();
      await expect(sessions.update(s, "X", { pendingPinHash: "2580" })).rejects.toThrow(/Argon2id/);
      await expect(
        // A freshly generated key: no real secret is ever written into the repository.
        sessions.update(s, "X", { note: Keypair.random().secret() }),
      ).rejects.toThrow();
      expect(await sessions.update(s, "CONFIRM_PIN", { pendingPinHash: await hashPin("2580") })).not.toBeNull();
      expect(() => assertSafeSessionData({ recipient: "+2348099999999", amount: "1000" })).not.toThrow();
    });

    it("purges long-expired sessions", async () => {
      await active("s1");
      now = new Date("2026-12-16T11:00:00Z");
      await active("s2");
      expect(await sessions.purgeExpired()).toBe(1);
      expect(await db.select().from(ussdSessions)).toHaveLength(1);
    });
  });

  describe("AuthService.login", () => {
    it("logs in with the correct PIN and marks the session", async () => {
      const user = await insertUser(db, PHONE);
      const s = await active("s1");
      const r = await auth.login(s, TEST_PIN);
      expect(r).toMatchObject({ ok: true, userId: user.id });
      if (r.ok) expect(r.session.userId).toBe(user.id);
      expect((await db.select().from(auditEvents)).map((e) => e.eventType)).toContain("auth.login");
    });

    it("reports unregistered numbers", async () => {
      expect(await auth.login(await active("s1"), TEST_PIN)).toEqual({ ok: false, reason: "not_registered" });
    });

    it("reports wrong PINs with attempts left, then locks", async () => {
      await insertUser(db, PHONE);
      const s = await active("s1");
      expect(await auth.login(s, "0001")).toEqual({ ok: false, reason: "incorrect_pin", attemptsRemaining: 2 });
      await auth.login(s, "0002");
      expect(await auth.login(s, "0003")).toMatchObject({ ok: false, reason: "locked" });
      expect(await auth.login(s, TEST_PIN)).toMatchObject({ ok: false, reason: "locked" });
    });

    it("cannot log a session in with another user's PIN proof", async () => {
      await insertUser(db, PHONE);
      const other = await insertUser(db, "+2348099999999");
      const proof = await pins.verifyUserPin(other.id, TEST_PIN);
      if (!proof.ok) throw new Error("setup");
      await expect(sessions.authenticate(await active("s1"), proof.proof)).rejects.toThrow(/wrong_user/);
    });

    it("cannot log in with a forged proof", async () => {
      const user = await insertUser(db, PHONE);
      const forged = { userId: user.id, verifiedAtMs: now.getTime() } as unknown as PinVerification;
      await expect(sessions.authenticate(await active("s1"), forged)).rejects.toThrow(/not_genuine/);
    });

    it("fails cleanly when the session expired during PIN entry", async () => {
      await insertUser(db, PHONE);
      const s = await active("s1");
      now = new Date("2026-12-16T10:05:00Z");
      expect(await auth.login(s, TEST_PIN)).toEqual({ ok: false, reason: "session_expired" });
    });
  });

  describe("AuthService.verifyTransactionPin", () => {
    it("requires a logged-in session and returns a single-use proof", async () => {
      await insertUser(db, PHONE);
      const s = await active("s1");
      expect(await auth.verifyTransactionPin(s, TEST_PIN)).toEqual({ ok: false, reason: "session_expired" });
      const login = await auth.login(s, TEST_PIN);
      if (!login.ok) throw new Error("login failed");
      const r = await auth.verifyTransactionPin(login.session, TEST_PIN);
      expect(r.ok).toBe(true);
      expect(await auth.verifyTransactionPin(login.session, "0001")).toMatchObject({ reason: "incorrect_pin" });
    });
  });
});
