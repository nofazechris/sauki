/**
 * Applies the SQL migrations in ./drizzle to DATABASE_URL (Neon).
 *
 *   npm run db:migrate
 */
import { existsSync } from "node:fs";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set (add it to .env.local)");
  const client = postgres(url, { max: 1, prepare: false });
  try {
    await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
    console.log("Migrations applied.");
  } finally {
    await client.end();
  }
}

main().catch((err: unknown) => {
  // Connection errors can echo the URL (with password); print the message class only.
  console.error("Migration failed:", err instanceof Error ? err.name + ": " + err.message.replace(/postgres(ql)?:\/\/\S+/g, "[url]") : err);
  process.exit(1);
});
