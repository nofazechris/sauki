/**
 * Countries whose phone numbers can register. Launch market: Nigeria only (product decision,
 * 2026-12-16; supersedes PRD §3.2). Other African markets can be added here later.
 *
 * Registration support is deliberately separate from USSD gateway availability: a number can
 * be registered (e.g. via the simulator) even where no live USSD short code exists yet.
 * Each market's gateway must be verified independently before flipping `ussdGateway`.
 */
export type SupportedCountry = "NG";

export interface CountryInfo {
  readonly iso: SupportedCountry;
  readonly name: string;
  readonly dialCode: string;
  readonly primary: boolean;
  /** "unverified" until a USSD provider is contracted and tested in that market. */
  readonly ussdGateway: "unverified" | "live";
}

export const SUPPORTED_COUNTRIES: Readonly<Record<SupportedCountry, CountryInfo>> = {
  NG: { iso: "NG", name: "Nigeria", dialCode: "+234", primary: true, ussdGateway: "unverified" },
};

export function isSupportedCountry(iso: string | undefined): iso is SupportedCountry {
  return iso !== undefined && Object.hasOwn(SUPPORTED_COUNTRIES, iso);
}
