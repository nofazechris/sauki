/**
 * Shows a QR code that opens Sauki's locked phone on your own phone, already unlocked.
 *
 *   npm run phone:link
 *   npm run phone:link -- https://your-domain.com
 *
 * The code holds the access key, so treat it like a password: don't film or share it. The key sits
 * after the "#" in the address, which browsers never send to a server.
 */
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import QRCode from "qrcode";

const FILE = ".env.mainnet";
const site = new URL(process.argv[2] ?? "https://sauki-mainnet.vercel.app");

const key = existsSync(FILE) ? parseEnv(readFileSync(FILE, "utf8")).SIMULATOR_ACCESS_KEY : undefined;
if (!key) {
  console.error(`No SIMULATOR_ACCESS_KEY in ${FILE}. Run npm run setup:mainnet first.`);
  process.exit(1);
}
if (site.protocol !== "https:") {
  console.error("Use an https:// address, so the key can't be read on the way.");
  process.exit(1);
}

async function main() {
  const link = new URL("/phone", site);
  link.hash = new URLSearchParams({ key: key! }).toString();
  console.log(await QRCode.toString(link.toString(), { type: "utf8", errorCorrectionLevel: "L" }));
  console.log(`Point your phone's camera at the code to open ${site.host}/phone.`);
  console.log("It contains your access key: don't film, share or screenshot it. Clear the screen when done.");
}

void main();
