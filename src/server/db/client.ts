import "server-only";
import path from "node:path";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getConfig } from "@/server/config/env";
import * as schema from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";

/*
 * Two drivers behind one `AppDatabase` type:
 *  - postgres://…  Neon PostgreSQL via postgres.js (the real deployment).
 *  - pglite:<dir>  In-process Postgres for trying the app locally without Neon. Development
 *                  only: single process, data in <dir>, migrations applied on first use.
 * Cached on globalThis so Next.js hot reloads don't open a second connection or PGlite instance.
 */
const globalDb = globalThis as unknown as { __appDb?: Promise<AppDatabase> };

export function getDb(): Promise<AppDatabase> {
  globalDb.__appDb ??= open(getConfig().databaseUrl);
  return globalDb.__appDb;
}

async function open(url: string): Promise<AppDatabase> {
  if (url.startsWith("pglite:")) {
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    const dir = path.resolve(/*turbopackIgnore: true*/ process.cwd(), url.slice("pglite:".length) || ".pglite");
    console.warn(`[db] Using local PGlite database in ${dir} (development only; use Neon for real deployments).`);
    const db = drizzle(new PGlite(dir), { schema });
    await migrate(db, { migrationsFolder: path.resolve(/*turbopackIgnore: true*/ process.cwd(), "drizzle") });
    return db as unknown as AppDatabase;
  }
  // TLS comes from the URL (`?sslmode=require` on Neon), so a local Postgres also works.
  // Prepared statements are off so Neon's pooled (PgBouncer) endpoint works.
  const client = postgres(url, { max: 5, prepare: false, idle_timeout: 20 });
  return drizzlePostgres(client, { schema }) as unknown as AppDatabase;
}
