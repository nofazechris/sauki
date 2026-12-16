/**
 * USSD text helpers. Screens must fit one USSD page (182 characters on most networks) and
 * use plain ASCII, which every handset's GSM 7-bit alphabet can display.
 */
export const USSD_MAX_CHARS = 182;

export function lines(...parts: (string | false | null | undefined)[]): string {
  return parts.filter((p): p is string => typeof p === "string" && p.length > 0).join("\n");
}

/** "10.5000000" → "10.50", "0.0000100" → "0.00001": at least 2 decimals, no trailing zeros. */
export function formatAmount(amount: string): string {
  const [whole = "0", frac = ""] = amount.split(".");
  const trimmed = frac.replace(/0+$/, "");
  return `${BigInt(whole).toString()}.${trimmed.padEnd(2, "0")}`;
}

/** GABCD...WXYZ: enough to recognise an address on a small screen. */
export function shortAddress(address: string): string {
  return address.length > 12 ? `${address.slice(0, 5)}...${address.slice(-4)}` : address;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "16 Dec 10:32" in UTC, independent of server locale. */
export function formatTime(d: Date): string {
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${hh}:${mm}`;
}

/** Strips control characters and caps length; USSD input is short digits or an address. */
export function sanitizeInput(raw: string): string {
  return raw.replace(/[^\x20-\x7E]/g, "").trim().slice(0, 64);
}
