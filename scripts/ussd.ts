/**
 * A phone in the terminal that plays the part of a USSD aggregator. It calls the real gateway
 * webhook (POST /api/ussd/form) the way Africa's Talking and others do: form fields, all inputs
 * so far joined by "*", and the shared secret. It never touches the browser simulator.
 *
 *   npm run ussd                                  -> dials as 08031234567 and asks for each reply
 *   npm run ussd -- 08121239876                   -> dials as another number
 *   npm run ussd -- 08031234567 1 1 2580 2580     -> sends these replies in order
 *
 * Start the app first with `npm run demo`. Set USSD_URL if it runs somewhere else.
 */
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline/promises";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const [number = "08031234567", ...scripted] = process.argv.slice(2);
const url = process.env.USSD_URL ?? "http://localhost:3000/api/ussd/form";
const secret = process.env.USSD_WEBHOOK_SECRET;

async function main() {
  if (!secret) throw new Error("USSD_WEBHOOK_SECRET is not set. Run `npm run demo` once; it creates one.");
  const digits = number.replace(/\D/g, "");
  const phoneNumber = digits.startsWith("0") ? `+234${digits.slice(1)}` : `+${digits}`;
  const sessionId = randomUUID();
  const inputs: string[] = [];
  const interactive = scripted.length === 0;
  const terminal = interactive ? createInterface({ input: process.stdin, output: process.stdout }) : null;

  try {
    for (;;) {
      const res = await fetch(url, {
        method: "POST",
        headers: { "x-ussd-secret": secret },
        body: new URLSearchParams({ sessionId, phoneNumber, serviceCode: "*384*78#", text: inputs.join("*") }),
      }).catch(() => null);
      if (!res) throw new Error(`Nothing answered at ${url}. Start the app with \`npm run demo\`.`);
      const body = await res.text();
      if (!res.ok) throw new Error(`The gateway webhook refused the request (${res.status}): ${body}`);

      console.log(`\n${body}`);
      if (!body.startsWith("CON ")) return;
      const next = terminal ? await terminal.question("> ") : scripted.shift();
      if (next === undefined) return;
      if (!terminal) console.log(`> ${next}`);
      inputs.push(next.trim());
    }
  } finally {
    terminal?.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
