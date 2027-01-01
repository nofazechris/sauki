import "server-only";
import { getServices } from "@/server/services";

const state = globalThis as unknown as { __jobsStarted?: boolean };

/**
 * In-process background loop for a single long-running Node server: detects external
 * deposits and settles payments whose outcome was unknown when the user was answered.
 * Runs once per process; each run finishes before the next is scheduled.
 */
export async function startBackgroundJobs(): Promise<void> {
  // Vercel pauses the process between requests, so timers don't work there: see after-response.ts.
  if (process.env.VERCEL) return;
  if (state.__jobsStarted) return;
  state.__jobsStarted = true;

  let services;
  try {
    services = await getServices();
  } catch {
    console.warn("[jobs] not started: server configuration is incomplete");
    state.__jobsStarted = false;
    return;
  }
  const seconds = services.config.jobs.pollSeconds;
  if (seconds === 0) return;

  const runIn = (ms: number) => setTimeout(() => void run(), ms).unref();
  const run = async () => {
    try {
      const deposits = await services.deposits.syncAll();
      const settled = (await services.payments.reconcilePending()) + ((await services.waiting?.settleDue()) ?? 0);
      await services.sessions.purgeExpired();
      if (deposits || settled) console.log(`[jobs] ${deposits} new deposit(s), ${settled} payment(s) settled`);
    } catch (err) {
      console.warn(`[jobs] run failed: ${err instanceof Error ? err.name : "error"}`);
    } finally {
      runIn(seconds * 1000);
    }
  };
  runIn(2000);
}
