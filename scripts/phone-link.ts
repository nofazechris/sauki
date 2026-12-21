/**
 * Opens a QR code in its own window that opens Sauki's locked phone on your phone, already unlocked.
 *
 *   npm run phone:link
 *   npm run phone:link -- https://your-domain.com
 *
 * The code holds the access key, so treat it like a password: don't film or share it. The key sits
 * after the "#" in the address, which browsers never send to a server. It is not printed here,
 * because terminal output gets copied and shared; the picture is deleted after a minute.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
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

  const dir = mkdtempSync(path.join(tmpdir(), "sauki-"));
  const remove = () => rmSync(dir, { recursive: true, force: true });
  process.on("SIGINT", () => {
    remove();
    process.exit(0);
  });
  try {
    const file = path.join(dir, "scan-with-your-phone.png");
    await QRCode.toFile(file, link.toString(), { errorCorrectionLevel: "L", scale: 12, margin: 4 });
    const opener = { darwin: "open", win32: "explorer" }[process.platform as string] ?? "xdg-open";
    if (spawnSync(opener, [file], { stdio: "ignore" }).error) throw new Error(`Could not open the picture with ${opener}.`);
    console.log(`Point your phone's camera at the code to open ${site.host}/phone.`);
    console.log("It holds your access key: don't film, share or screenshot it. Close the picture when done.");
    await wait(60_000);
  } finally {
    remove();
  }
}

void main();
