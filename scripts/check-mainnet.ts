/**
 * Checks `.env.mainnet` before the closed beta goes online. It only reads: no migration, no
 * transaction, no change to any file. It never prints a secret, a phone number or the database
 * address.
 *
 *   npm run check:mainnet
 */
import { existsSync, readFileSync } from "node:fs";
import { parseEnv as parseEnvFile } from "node:util";
import { Keypair } from "@stellar/stellar-sdk";
import postgres from "postgres";
import { EnvValidationError, parseEnv } from "@/server/config/env";

const FILE = ".env.mainnet";
/** The funding account's own reserve plus a little for network fees. */
const FUNDING_RESERVE_XLM = 1.1;

let problems = 0;
const ok = (text: string) => console.log(`  OK       ${text}`);
const todo = (text: string) => {
  problems++;
  console.log(`  TO DO    ${text}`);
};

const readFile = (file: string) => (existsSync(file) ? parseEnvFile(readFileSync(file, "utf8")) : {});

async function checkDatabase(url: string | undefined) {
  if (!url) return todo("DATABASE_URL is empty: paste the address of a new Neon project");
  if (!/^postgres(ql)?:\/\//.test(url)) return todo("DATABASE_URL must start with postgresql://");
  const testnetUrls = [".env.online", ".env.local"].map((f) => readFile(f).DATABASE_URL);
  if (testnetUrls.includes(url)) return todo("DATABASE_URL is the Testnet database: create a separate Neon project for mainnet");
  const client = postgres(url, { max: 1, prepare: false, connect_timeout: 15, onnotice: () => undefined });
  try {
    const [row] = await client<{ used: boolean }[]>`select to_regclass('public.wallets') is not null as used`;
    if (row?.used) {
      const [testnet] = await client<{ n: number }[]>`select count(*)::int as n from wallets where network <> 'public'`;
      if (testnet?.n) return todo("This database already holds Testnet wallets: use a separate one for mainnet");
    }
    ok("Database: connected, and separate from Testnet");
  } catch {
    todo("Database: could not connect. Check that the whole address was pasted");
  } finally {
    await client.end({ timeout: 5 }).catch(() => undefined);
  }
}

async function checkFunding(address: string, needed: number, people: number) {
  const res = await fetch(`https://horizon.stellar.org/accounts/${address}`, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!res) return todo(`Funding account: this network can't reach Stellar. Look at https://stellar.expert/explorer/public/account/${address}`);
  if (res.status !== 404 && !res.ok) return todo(`Funding account: Stellar answered ${res.status}. Try again in a minute`);
  const body = res.ok ? ((await res.json()) as { balances: { asset_type: string; balance: string }[] }) : null;
  const balance = Number(body?.balances.find((b) => b.asset_type === "native")?.balance ?? 0);
  const enough = `${needed.toFixed(1)} XLM opens ${people} wallet${people === 1 ? "" : "s"}`;
  if (balance >= needed) ok(`Funding account: ${balance} XLM (${enough})`);
  else todo(`Funding account: ${balance} XLM, but ${enough}. Send XLM to ${address}`);
}

async function main() {
  if (!existsSync(FILE)) throw new Error(`${FILE} does not exist. Run \`npm run setup:mainnet\` first.`);
  const env = readFile(FILE);
  console.log("\nMainnet closed beta, before going online:\n");

  if (env.MAINNET_KEY_RISK_ACCEPTED) ok("Key risk: accepted");
  else todo("MAINNET_KEY_RISK_ACCEPTED is empty: read the risk in docs/CLOSED-BETA.md first");
  const people = (env.BETA_INVITED_NUMBERS ?? "").split(/[,;]/).filter((n) => n.trim()).length;
  if (people) ok(`Invite list: ${people} number${people === 1 ? "" : "s"}`);
  else todo("BETA_INVITED_NUMBERS is empty: add the phone numbers that may join, separated by commas");

  // Empty values are reported above, so fill them here to see whether anything else is wrong.
  try {
    parseEnv({
      ...env,
      DATABASE_URL: env.DATABASE_URL || "postgresql://unset",
      BETA_INVITED_NUMBERS: env.BETA_INVITED_NUMBERS || "08031234567",
      MAINNET_KEY_RISK_ACCEPTED: env.MAINNET_KEY_RISK_ACCEPTED || "keys-encrypted-on-server",
    });
    if (env.STELLAR_NETWORK === "public") ok("Other settings: valid for mainnet");
    else todo("STELLAR_NETWORK must be public");
  } catch (err) {
    if (!(err instanceof EnvValidationError)) throw err;
    for (const p of err.problems) todo(p);
  }

  await checkDatabase(env.DATABASE_URL);
  if (env.PLATFORM_FUNDING_SECRET) {
    const address = Keypair.fromSecret(env.PLATFORM_FUNDING_SECRET).publicKey();
    await checkFunding(address, FUNDING_RESERVE_XLM + Math.max(people, 1) * Number(env.WALLET_STARTING_BALANCE_XLM || 3), Math.max(people, 1));
  }

  console.log(problems ? `\n${problems} thing${problems === 1 ? "" : "s"} left to do.\n` : "\nReady. Next: docs/CLOSED-BETA.md, step 6.\n");
  process.exitCode = problems ? 1 : 0;
}

main().catch((err: unknown) => {
  // Never print a raw error: connection and key errors can contain secrets.
  const known = err instanceof Error && err.message.startsWith(FILE);
  console.error(known ? (err as Error).message : "The check could not finish. Compare .env.mainnet with .env.example.");
  process.exit(1);
});
