import { timingSafeEqual } from "node:crypto";

/** Constant-time comparison of a configured shared secret with the one a request sent. */
export function sharedSecretMatches(expected: string, given: string | null): boolean {
  if (!given) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}
