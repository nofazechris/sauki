import { parsePhoneNumberWithError, ParseError } from "libphonenumber-js/max";
import { isSupportedCountry, SUPPORTED_COUNTRIES, type SupportedCountry } from "@/server/phone/countries";

export type PhoneResult =
  | { readonly ok: true; readonly e164: string; readonly country: SupportedCountry }
  | { readonly ok: false; readonly error: "invalid_phone" | "unsupported_country" };

/**
 * Normalises user or gateway input to E.164 (PRD §6.2).
 *
 * `defaultCountry` lets users type local numbers ("0803 123 4567") when the caller knows
 * their country, e.g. the sender's own country when entering a recipient. Numbers with a
 * "+" or international "00" prefix are parsed on their own.
 *
 * Only the African launch countries in SUPPORTED_COUNTRIES are accepted.
 */
export function normalizePhoneNumber(input: string, defaultCountry?: SupportedCountry): PhoneResult {
  const cleaned = input.trim().replace(/^00/, "+");
  if (!/^\+?[\d\s().-]{6,24}$/.test(cleaned)) return { ok: false, error: "invalid_phone" };

  let parsed;
  try {
    parsed = parsePhoneNumberWithError(cleaned, defaultCountry);
  } catch (err) {
    if (err instanceof ParseError) return { ok: false, error: "invalid_phone" };
    throw err;
  }

  if (!parsed.isValid()) {
    // A well-formed number from a country we don't serve is "unsupported", not "invalid".
    const known = parsed.country ?? undefined;
    return { ok: false, error: known && !isSupportedCountry(known) ? "unsupported_country" : "invalid_phone" };
  }
  if (!isSupportedCountry(parsed.country)) return { ok: false, error: "unsupported_country" };

  return { ok: true, e164: parsed.number, country: parsed.country };
}

/** "+2348031234567" → "+234 *** *** 4567" for confirmation screens (PRD §10.1 step 5). */
export function maskPhoneNumber(e164: string): string {
  const country = Object.values(SUPPORTED_COUNTRIES)
    .filter((c) => e164.startsWith(c.dialCode))
    .sort((a, b) => b.dialCode.length - a.dialCode.length)[0];
  const code = country?.dialCode ?? e164.slice(0, 4);
  return `${code} *** *** ${e164.slice(-4)}`;
}
