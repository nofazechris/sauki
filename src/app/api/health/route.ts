import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getConfig } from "@/server/config/env";
import { getDb } from "@/server/db/client";

export const dynamic = "force-dynamic";

/** Liveness check: configuration, database and Horizon. Reports names only, never values. */
export async function GET() {
  const checks: Record<string, "ok" | "error"> = { config: "error", database: "error", horizon: "error" };
  let network: string | null = null;
  try {
    const config = getConfig();
    checks.config = "ok";
    network = config.stellar.network;

    const [db, horizon] = await Promise.allSettled([
      getDb().then((db) => db.execute(sql`select 1`)),
      fetch(config.stellar.horizonUrl, { signal: AbortSignal.timeout(5000) }).then((r) => {
        if (!r.ok) throw new Error(String(r.status));
      }),
    ]);
    checks.database = db.status === "fulfilled" ? "ok" : "error";
    checks.horizon = horizon.status === "fulfilled" ? "ok" : "error";
  } catch {
    // Config invalid: leave remaining checks as error. Details go to server logs only.
    console.error("[health] configuration is invalid; run the app to see which variables");
  }
  const healthy = Object.values(checks).every((c) => c === "ok");
  return NextResponse.json({ status: healthy ? "ok" : "degraded", network, checks }, { status: healthy ? 200 : 503 });
}
