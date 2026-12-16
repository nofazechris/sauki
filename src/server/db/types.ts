import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type * as schema from "@/server/db/schema";

/**
 * Driver-agnostic database handle. Production uses postgres.js against Neon; tests use
 * PGlite (in-process Postgres) running the same migrations. Services depend only on this.
 */
export type AppDatabase = PgDatabase<PgQueryResultHKT, typeof schema>;
