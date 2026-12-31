import "server-only";
import { after } from "next/server";
import type { PaymentService } from "@/server/payments/payment-service";
import type { WaitingPayments } from "@/server/payments/waiting-payments";
import type { SessionService } from "@/server/auth/sessions";

/*
 * Work that continues after the answer is sent. A normal server just keeps running, but a
 * serverless host (Vercel) pauses the process once it has answered unless told to wait.
 */

/** Keeps the host running until `work` ends. Does nothing outside a request. */
export function keepAlive(work: Promise<unknown>): void {
  try {
    after(() => work.catch(() => undefined));
  } catch {
    // Not inside a request (background loop, script): the process keeps running by itself.
  }
}

/**
 * On Vercel there is no background loop (see jobs.ts), so each USSD request settles payments
 * whose outcome was still unknown, after its answer is sent. Deposits need no loop: balances
 * are read from Stellar, and opening the history picks up new deposits.
 */
export function settleAfterResponse(s: {
  payments: Pick<PaymentService, "reconcilePending">;
  sessions: Pick<SessionService, "purgeExpired">;
  waiting?: Pick<WaitingPayments, "settleDue"> | undefined;
}): void {
  if (!process.env.VERCEL) return;
  after(async () => {
    try {
      await s.payments.reconcilePending();
      await s.waiting?.settleDue();
      await s.sessions.purgeExpired();
    } catch (err) {
      console.warn(`[after] settling failed: ${err instanceof Error ? err.name : "error"}`);
    }
  });
}
