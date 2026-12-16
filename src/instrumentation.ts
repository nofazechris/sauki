/** Next.js server start hook: launches background jobs in the Node.js runtime only. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startBackgroundJobs } = await import("@/server/jobs");
    await startBackgroundJobs();
  }
}
