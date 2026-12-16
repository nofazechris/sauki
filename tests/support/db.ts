import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { hashPin } from "@/server/auth/pin-hash";
import * as schema from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";

/** Fresh in-process Postgres with the real migrations applied. */
export async function createTestDb(): Promise<{ db: AppDatabase; close: () => Promise<void> }> {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: "./drizzle" });
  return { db: db as unknown as AppDatabase, close: () => client.close() };
}

/** PIN for users created by `insertUser`. Hashed once per test run (Argon2id is deliberately slow). */
export const TEST_PIN = "2580";
let testPinHash: Promise<string> | null = null;

export async function insertUser(db: AppDatabase, phoneNumber = "+2348012345678", countryCode = "NG") {
  testPinHash ??= hashPin(TEST_PIN);
  const [user] = await db
    .insert(schema.users)
    .values({ phoneNumber, countryCode, pinHash: await testPinHash })
    .returning();
  if (!user) throw new Error("insert failed");
  return user;
}
