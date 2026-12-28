/**
 * Makes one beta user's private link to Sauki's locked phone and copies a ready-to-send message.
 *
 *   npm run phone:invite
 *
 * First add the number to BETA_INVITED_NUMBERS on the server and redeploy. The link works for that
 * number only, and stops working when the number is taken off the list. It is checked against the
 * live site first, and it is never printed, because terminal output gets copied and shared.
 */
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { parseEnv } from "node:util";
import { personalAccessKey } from "@/server/auth/demo-phone-access";
import { normalizePhoneNumber } from "@/server/phone/normalize";

const FILE = ".env.mainnet";

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

async function main() {
  const site = new URL(process.argv[2] ?? "https://sauki.xyz");
  if (site.protocol !== "https:") stop("Use an https:// address, so the key can't be read on the way.");
  const accessKey = existsSync(FILE) ? parseEnv(readFileSync(FILE, "utf8")).SIMULATOR_ACCESS_KEY : undefined;
  if (!accessKey) stop(`No SIMULATOR_ACCESS_KEY in ${FILE}. Run npm run setup:mainnet first.`);

  // Asked for, not passed as an argument: commands are kept in the terminal's history.
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const phone = normalizePhoneNumber(await terminal.question("Their Nigerian number: "), "NG");
  terminal.close();
  if (!phone.ok) stop("That is not a valid Nigerian number.");

  const key = personalAccessKey(accessKey, phone.e164);
  // Dials once and stops at the welcome screen. Nothing is created and no money moves.
  const res = await fetch(new URL("/api/simulator", site), {
    method: "POST",
    headers: { "content-type": "application/json", "x-simulator-key": key },
    body: JSON.stringify({ sessionId: randomUUID(), phoneNumber: phone.e164, input: "" }),
    signal: AbortSignal.timeout(20_000),
  }).catch(() => stop(`Could not reach ${site.host}. Check the internet connection and try again.`));
  if (res.status === 401) {
    stop(`Not ready: ${site.host} doesn't accept this number yet.\nAdd it to BETA_INVITED_NUMBERS in Vercel, redeploy, then run this again.`);
  }
  if (!res.ok) stop(`${site.host} answered with an error (${res.status}). Nothing was copied.`);

  const link = new URL("/phone", site);
  link.hash = new URLSearchParams({ number: phone.e164, key }).toString();
  const message = [
    "You're in the Sauki beta! Open this on your phone:",
    link.toString(),
    "",
    "Dial *384*78#, choose Create account, and pick a PIN only you know. Never share the PIN, not even with me.",
    "",
    "This link is private and only works for your number. It's an early beta with real money, so only keep a small amount in it.",
  ].join("\n");

  const [command, ...args] = { darwin: ["pbcopy"], win32: ["clip"] }[process.platform as string] ?? ["xclip", "-selection", "clipboard"];
  const copied = spawnSync(command!, args, { input: message });
  if (copied.error || copied.status !== 0) stop(`Could not copy the message with ${command}.`);
  console.log("Ready. The message with their private link is copied: paste it in a private chat with them.");
  console.log("Send it to that person only. Don't post it or screenshot it.");
}

void main();
