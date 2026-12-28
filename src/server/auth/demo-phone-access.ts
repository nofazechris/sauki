import { createHmac } from "node:crypto";
import { sharedSecretMatches } from "@/server/auth/shared-secret";
import { normalizePhoneNumber } from "@/server/phone/normalize";

/**
 * A key for the demo phone that works for one phone number only, so a beta user can be let in
 * without the operator's key, which opens the phone for any number. It is derived from the
 * operator's key, so nothing is stored, and it can't be turned back into that key.
 */
export function personalAccessKey(accessKey: string, e164: string): string {
  return createHmac("sha256", accessKey).update(`sauki/demo-phone/v1/${e164}`).digest("base64url");
}

/**
 * May this request use the demo phone as `phoneNumber`? Yes with the operator's key, or with that
 * number's own key while it is on the invite list. Taking a number off the list ends its key;
 * changing the operator's key ends them all.
 */
export function mayUseDemoPhone(
  given: string | null,
  phoneNumber: string,
  { accessKey, invitedNumbers }: { accessKey: string; invitedNumbers: readonly string[] },
): boolean {
  if (sharedSecretMatches(accessKey, given)) return true;
  // Read exactly as the USSD engine reads it, so the number checked is the number used.
  const phone = normalizePhoneNumber(phoneNumber);
  return phone.ok && invitedNumbers.includes(phone.e164) && sharedSecretMatches(personalAccessKey(accessKey, phone.e164), given);
}
