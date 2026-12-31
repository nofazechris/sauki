/**
 * Makes one beta user's private link to Sauki's locked phone and copies a ready-to-send message.
 *
 *   npm run phone:invite
 *
 * If the live site doesn't know the number yet, this copies the whole invite list with the number
 * added, to paste into BETA_INVITED_NUMBERS on the server, and waits for the redeploy. Everyone
 * invited is remembered in .env.beta-numbers (git-ignored), because hosts replace the whole value
 * and may hide the old one.
 *
 * The link works for that number only, and stops working when the number is taken off the list. It
 * is never printed, because terminal output gets copied and shared.
 */
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { parseEnv } from "node:util";
import { personalAccessKey } from "@/server/auth/demo-phone-access";
import { normalizePhoneNumber } from "@/server/phone/normalize";

const FILE = ".env.mainnet";
const LIST = ".env.beta-numbers";
const WAIT_MINUTES = 15;

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

function copy(text: string, what: string) {
  const [command, ...args] = { darwin: ["pbcopy"], win32: ["clip"] }[process.platform as string] ?? ["xclip", "-selection", "clipboard"];
  const copied = spawnSync(command!, args, { input: text });
  if (copied.error || copied.status !== 0) stop(`Could not copy ${what} with ${command}.`);
}

/** Everyone invited so far, starting from the list in .env.mainnet the first time. */
function readList(fallback: string): string[] {
  const text = existsSync(LIST) ? readFileSync(LIST, "utf8") : fallback;
  const entries = text.split(/[,;\n]/).map((n) => n.trim()).filter(Boolean);
  return [
    ...new Set(
      entries.map((n, i) => {
        const phone = normalizePhoneNumber(n, "NG");
        // One bad entry stops the whole site from starting, so it must never reach the server.
        if (!phone.ok) stop(`Entry ${i + 1} in ${existsSync(LIST) ? LIST : FILE} is not a valid Nigerian number. Fix it, then run this again.`);
        return phone.e164;
      }),
    ),
  ];
}

async function main() {
  const site = new URL(process.argv[2] ?? "https://sauki.xyz");
  if (site.protocol !== "https:") stop("Use an https:// address, so the key can't be read on the way.");
  const env = existsSync(FILE) ? parseEnv(readFileSync(FILE, "utf8")) : {};
  const accessKey = env.SIMULATOR_ACCESS_KEY;
  if (!accessKey) stop(`No SIMULATOR_ACCESS_KEY in ${FILE}. Run npm run setup:mainnet first.`);

  // Asked for, not passed as an argument: commands are kept in the terminal's history.
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const phone = normalizePhoneNumber(await terminal.question("Their Nigerian number: "), "NG");
  terminal.close();
  if (!phone.ok) stop("That is not a valid Nigerian number.");

  const key = personalAccessKey(accessKey, phone.e164);
  // Dials once and stops at the welcome screen. Nothing is created and no money moves.
  const dial = () =>
    fetch(new URL("/api/simulator", site), {
      method: "POST",
      headers: { "content-type": "application/json", "x-simulator-key": key },
      body: JSON.stringify({ sessionId: randomUUID(), phoneNumber: phone.e164, input: "" }),
      signal: AbortSignal.timeout(20_000),
    });

  const list = readList(env.BETA_INVITED_NUMBERS ?? "");
  if (!list.includes(phone.e164)) list.push(phone.e164);
  writeFileSync(LIST, `${list.join("\n")}\n`, { mode: 0o600 });

  let res = await dial().catch(() => stop(`Could not reach ${site.host}. Check the internet connection and try again.`));
  if (res.status === 401) {
    copy(list.join(","), "the list");
    console.log(`\nThis number is new, so the full list is copied (${list.length} numbers, theirs included).`);
    console.log("1. In Vercel, edit BETA_INVITED_NUMBERS: clear the box, paste, save.");
    console.log("2. Redeploy.");
    console.log("Leave this window open. It copies their link when the site is ready.\n");
    const deadline = Date.now() + WAIT_MINUTES * 60_000;
    while (res.status === 401) {
      if (Date.now() > deadline) stop("Still not ready. Check that the redeploy finished, then run this again. The number is remembered.");
      await sleep(10_000);
      // The internet dropping for a moment shouldn't end the wait.
      res = await dial().catch(() => res);
    }
  }
  if (!res.ok) stop(`${site.host} answered with an error (${res.status}). No link was copied. If you just changed the list, check it for a typo.`);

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

  copy(message, "the message");
  console.log("Ready. The message with their private link is copied: paste it in a private chat with them.");
  console.log("Send it to that person only. Don't post it or screenshot it.");
}

void main();
