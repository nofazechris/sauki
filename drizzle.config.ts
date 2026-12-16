import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/server/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    // Only needed for `db:studio`/`push`; `db:generate` works offline.
    url: process.env.DATABASE_URL ?? "postgres://localhost/unused",
  },
  strict: true,
  verbose: true,
});
