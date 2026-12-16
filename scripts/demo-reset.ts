/**
 * Wipes the LOCAL demo database so a demo can be recorded from scratch.
 * Works only when DATABASE_URL is a local PGlite folder (pglite:<dir> inside this project);
 * it refuses to touch Neon or any other real database. Stop `npm run dev` first.
 *
 *   npm run demo:reset
 *
 * Wallets already created on Stellar Testnet stay on-chain; they are simply forgotten locally,
 * so the same phone numbers can register again and get new wallets.
 */
import { existsSync, rmSync } from "node:fs";
import { relative, resolve } from "node:path";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const url = process.env.DATABASE_URL ?? "";
if (!url.startsWith("pglite:")) {
  console.error("demo:reset only works with a local PGlite database (DATABASE_URL=pglite:...). Nothing was deleted.");
  process.exit(1);
}
const dir = resolve(url.slice("pglite:".length) || ".pglite");
const rel = relative(process.cwd(), dir);
if (!rel || rel.startsWith("..") || resolve(rel) !== dir) {
  console.error("The PGlite folder must be inside this project. Nothing was deleted.");
  process.exit(1);
}
if (!existsSync(dir)) {
  console.log(`No local database at ${rel}; nothing to reset.`);
} else {
  rmSync(dir, { recursive: true, force: true });
  console.log(`Deleted local demo database ${rel}. Start the app again with: npm run dev`);
}
