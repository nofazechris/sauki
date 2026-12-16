import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { hashPin, verifyPinHash } from "@/server/auth/pin-hash";
import { checkPinPolicy } from "@/server/auth/pin-policy";
import { PinService } from "@/server/auth/pin-service";
import { auditEvents, users } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";
import { createTestDb, insertUser, TEST_PIN } from "./support/db";

const policy = { minLength: 4, maxLength: 6 };

describe("PIN policy", () => {
  it.each(["2580", "73915", "906142"])("accepts %s", (pin) => expect(checkPinPolicy(pin, policy)).toEqual({ ok: true }));
  it.each(["123", "1234567", "12a4", " 2580", "25.0", ""])("rejects badly formed %j", (pin) =>
    expect(checkPinPolicy(pin, policy)).toEqual({ ok: false, error: "pin_format" }),
  );
  it.each(["0000", "1111", "1234", "4321", "123456", "98765"])("rejects guessable %s", (pin) =>
    expect(checkPinPolicy(pin, policy)).toEqual({ ok: false, error: "pin_too_weak" }),
  );
  it("honours a stricter configured length", () => {
    expect(checkPinPolicy("2580", { minLength: 6, maxLength: 6 })).toEqual({ ok: false, error: "pin_format" });
  });
});

describe("PIN hashing", () => {
  it("uses salted Argon2id and never stores the PIN", async () => {
    const a = await hashPin("2580");
    const b = await hashPin("2580");
    expect(a).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(a).not.toBe(b); // per-hash salt
    expect(a).not.toContain("2580");
    expect(await verifyPinHash(a, "2580")).toBe(true);
    expect(await verifyPinHash(a, "2581")).toBe(false);
    expect(await verifyPinHash("plaintext", "plaintext")).toBe(false);
  });
});

describe("PinService.verifyUserPin", () => {
  let db: AppDatabase;
  let close: () => Promise<void>;
  let now: Date;
  let pins: PinService;
  let userId: string;

  beforeEach(async () => {
    ({ db, close } = await createTestDb());
    now = new Date("2026-12-16T10:00:00Z");
    pins = new PinService(db, { ...policy, maxAttempts: 3, lockoutMinutes: 30 }, () => now);
    userId = (await insertUser(db)).id;
  });
  afterEach(() => close());

  it("returns a proof for the correct PIN", async () => {
    const r = await pins.verifyUserPin(userId, TEST_PIN);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.proof.userId).toBe(userId);
  });

  it("counts down remaining attempts, then locks", async () => {
    expect(await pins.verifyUserPin(userId, "0001")).toEqual({ ok: false, reason: "incorrect", attemptsRemaining: 2 });
    expect(await pins.verifyUserPin(userId, "0002")).toEqual({ ok: false, reason: "incorrect", attemptsRemaining: 1 });
    const locked = await pins.verifyUserPin(userId, "0003");
    expect(locked).toMatchObject({ ok: false, reason: "locked" });
    if (!locked.ok && locked.reason === "locked") {
      expect(locked.lockedUntil.toISOString()).toBe("2026-12-16T10:30:00.000Z");
    }
  });

  it("refuses even the correct PIN while locked, and accepts it after the lockout", async () => {
    for (const p of ["0001", "0002", "0003"]) await pins.verifyUserPin(userId, p);
    expect(await pins.verifyUserPin(userId, TEST_PIN)).toMatchObject({ ok: false, reason: "locked" });

    now = new Date("2026-12-16T10:31:00Z");
    expect((await pins.verifyUserPin(userId, TEST_PIN)).ok).toBe(true);
    const [u] = await db.select().from(users).where(eq(users.id, userId));
    expect(u!.failedPinAttempts).toBe(0);
    expect(u!.lockedUntil).toBeNull();
  });

  it("starts a fresh count after a lockout expires", async () => {
    for (const p of ["0001", "0002", "0003"]) await pins.verifyUserPin(userId, p);
    now = new Date("2026-12-16T10:31:00Z");
    expect(await pins.verifyUserPin(userId, "0004")).toEqual({ ok: false, reason: "incorrect", attemptsRemaining: 2 });
  });

  it("a correct PIN resets the failure count", async () => {
    await pins.verifyUserPin(userId, "0001");
    await pins.verifyUserPin(userId, "0002");
    await pins.verifyUserPin(userId, TEST_PIN);
    expect(await pins.verifyUserPin(userId, "0003")).toEqual({ ok: false, reason: "incorrect", attemptsRemaining: 2 });
  });

  it("parallel guesses cannot exceed the attempt limit", async () => {
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => pins.verifyUserPin(userId, `000${i}`)));
    expect(results.every((r) => !r.ok)).toBe(true);
    const [u] = await db.select().from(users).where(eq(users.id, userId));
    expect(u!.failedPinAttempts).toBeLessThanOrEqual(3);
    expect(u!.lockedUntil).not.toBeNull();
    expect(await pins.verifyUserPin(userId, TEST_PIN)).toMatchObject({ ok: false, reason: "locked" });
  });

  it("refuses suspended accounts and unknown users without revealing which", async () => {
    await db.update(users).set({ accountStatus: "suspended" }).where(eq(users.id, userId));
    expect(await pins.verifyUserPin(userId, TEST_PIN)).toEqual({ ok: false, reason: "account_unavailable" });
    expect(await pins.verifyUserPin("00000000-0000-4000-8000-000000000000", TEST_PIN)).toEqual({
      ok: false,
      reason: "account_unavailable",
    });
  });

  it("audits failures and lockouts without recording the PIN", async () => {
    for (const p of ["7391", "7392", "7393"]) await pins.verifyUserPin(userId, p);
    const events = await db.select().from(auditEvents);
    expect(events.map((e) => e.eventType)).toEqual(["auth.pin_failed", "auth.pin_failed", "auth.locked"]);
    expect(JSON.stringify(events)).not.toMatch(/739[123]/);
  });
});
