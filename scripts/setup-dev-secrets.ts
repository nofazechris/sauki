/**
 * Creates .env.local from .env.example and fills in development secrets that are empty:
 *   - DEV_SIGNER_MASTER_KEY: 32 random bytes (base64)
 *   - PLATFORM_FUNDING_SECRET: a new Testnet keypair, funded with Friendbot
 *   - USSD_WEBHOOK_SECRET (.env.local only): a random secret for the gateway webhook
 *   - DATABASE_URL (.env.local only): a local in-process database, so no database server is needed
 * Secrets are written to the file only and are never printed. Existing values are kept.
 *
 *   npm run demo                         -> .env.local, then starts the app
 *   npm run setup:dev                    -> .env.local (this computer)
 *   npm run setup:dev -- .env.online     -> a separate file for a hosted Testnet site
 */
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";

const ENV_FILE = process.argv[2] ?? ".env.local";
if (!/^\.env\.[a-z0-9-]+$/.test(ENV_FILE)) {
  console.error("The file name must look like .env.something (git-ignored).");
  process.exit(1);
}
const FRIENDBOT = "https://friendbot.stellar.org";

function readValue(lines: string[], key: string): string {
  const line = lines.find((l) => l.startsWith(`${key}=`));
  return line ? line.slice(key.length + 1).trim() : "";
}

function setValue(lines: string[], key: string, value: string): void {
  const i = lines.findIndex((l) => l.startsWith(`${key}=`));
  if (i >= 0) lines[i] = `${key}=${value}`;
  else lines.push(`${key}=${value}`);
}

async function main() {
  if (!existsSync(ENV_FILE)) {
    copyFileSync(".env.example", ENV_FILE);
    console.log(`Created ${ENV_FILE} from .env.example`);
  }
  const lines = readFileSync(ENV_FILE, "utf8").split("\n");
  const network = readValue(lines, "STELLAR_NETWORK") || "testnet";

  if (!readValue(lines, "DEV_SIGNER_MASTER_KEY")) {
    setValue(lines, "DEV_SIGNER_MASTER_KEY", randomBytes(32).toString("base64"));
    console.log("Generated DEV_SIGNER_MASTER_KEY");
  } else {
    console.log("DEV_SIGNER_MASTER_KEY already set, kept");
  }

  // Lets `npm run ussd` reach the gateway webhook on this computer.
  if (ENV_FILE === ".env.local" && !readValue(lines, "USSD_WEBHOOK_SECRET")) {
    setValue(lines, "USSD_WEBHOOK_SECRET", randomBytes(24).toString("hex"));
    console.log("Generated USSD_WEBHOOK_SECRET");
  }

  if (!readValue(lines, "PLATFORM_FUNDING_SECRET")) {
    if (network !== "testnet") throw new Error("Refusing to generate a funding account for a non-testnet network");
    const kp = Keypair.random();
    const res = await fetch(`${FRIENDBOT}?addr=${encodeURIComponent(kp.publicKey())}`);
    if (!res.ok) throw new Error(`Friendbot failed (${res.status}). Try again in a minute.`);
    setValue(lines, "PLATFORM_FUNDING_SECRET", kp.secret());
    console.log(`Created and funded Testnet platform account ${kp.publicKey()}`);
    console.log(`  https://stellar.expert/explorer/testnet/account/${kp.publicKey()}`);
  } else {
    console.log("PLATFORM_FUNDING_SECRET already set, kept");
  }

  if (ENV_FILE === ".env.local" && !readValue(lines, "DATABASE_URL")) {
    setValue(lines, "DATABASE_URL", "pglite:.pglite");
    console.log("Using a local database in .pglite (set DATABASE_URL in .env.local to use Neon instead)");
  }

  writeFileSync(ENV_FILE, lines.join("\n"), { mode: 0o600 });
  if (!readValue(lines, "DATABASE_URL")) {
    console.log(`\nNext: paste your Neon connection string into DATABASE_URL in ${ENV_FILE}, then run npm run db:migrate`);
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : "Setup failed");
  process.exit(1);
});
