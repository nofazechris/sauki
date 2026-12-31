import { auditEvents } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";

const SENSITIVE_KEY = /pin|secret|seed|private|password|passcode|token|mnemonic|master/i;

/** Removes anything that looks like a credential before it reaches the audit log. */
export function redact(value: unknown, depth = 0): unknown {
  if (depth > 5) return "[truncated]";
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        k,
        SENSITIVE_KEY.test(k) ? "[redacted]" : redact(v, depth + 1),
      ]),
    );
  }
  // Stellar secret seeds are 56-char base32 strings starting with S.
  if (typeof value === "string" && /^S[A-Z2-7]{55}$/.test(value)) return "[redacted]";
  return value;
}

export type AuditEventType =
  | "wallet.provisioning_started"
  | "wallet.provisioned"
  | "wallet.provisioning_failed"
  | "wallet.provisioning_unconfirmed"
  | "user.registered"
  | "auth.login"
  | "auth.pin_failed"
  | "auth.locked"
  | "auth.pin_changed"
  | "payment.sent"
  | "payment.failed"
  | "payment.pending"
  | "wallet.trustline_added"
  | "deposit.received"
  | "waiting_payment.claimed"
  | "waiting_payment.returned";

export async function recordAuditEvent(
  db: AppDatabase,
  event: { userId: string | null; eventType: AuditEventType; metadata?: Record<string, unknown> },
): Promise<void> {
  await db.insert(auditEvents).values({
    userId: event.userId,
    eventType: event.eventType,
    metadata: redact(event.metadata ?? {}) as Record<string, unknown>,
  });
}
