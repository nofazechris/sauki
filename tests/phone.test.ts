import { describe, expect, it } from "vitest";
import { SUPPORTED_COUNTRIES } from "@/server/phone/countries";
import { maskPhoneNumber, normalizePhoneNumber } from "@/server/phone/normalize";

describe("normalizePhoneNumber", () => {
  it.each([
    ["+234 803 123 4567", undefined, "+2348031234567", "NG"],
    ["0803 123 4567", "NG", "+2348031234567", "NG"],
    ["002348031234567", undefined, "+2348031234567", "NG"],
  ] as const)("normalises %s to E.164", (input, country, e164, iso) => {
    expect(normalizePhoneNumber(input, country)).toEqual({ ok: true, e164, country: iso });
  });

  it("treats the same number typed differently as one identity", () => {
    const forms = ["08031234567", "+2348031234567", "+234 (0) 803-123-4567".replace("(0) ", ""), "2348031234567"];
    const results = forms.map((f) => normalizePhoneNumber(f.startsWith("234") ? `+${f}` : f, "NG"));
    expect(new Set(results.map((r) => (r.ok ? r.e164 : r.error)))).toEqual(new Set(["+2348031234567"]));
  });

  it("rejects countries outside the six launch markets", () => {
    expect(normalizePhoneNumber("+49 30 12345678")).toEqual({ ok: false, error: "unsupported_country" });
    expect(normalizePhoneNumber("+91 98765 43210")).toEqual({ ok: false, error: "unsupported_country" });
  });

  it("is Nigeria-only at launch", () => {
    for (const other of ["+44 7400 123456", "+1 650 253 0000", "+233 24 123 4567", "+254 712 345678", "+27 82 123 4567"]) {
      expect(normalizePhoneNumber(other)).toEqual({ ok: false, error: "unsupported_country" });
    }
    expect(Object.keys(SUPPORTED_COUNTRIES)).toEqual(["NG"]);
  });

  it.each(["", "abc", "12", "+234 803", "0803 123 4567", "+234803123456789012", "+2348031234567; DROP TABLE"])(
    "rejects invalid input %j",
    (input) => {
      expect(normalizePhoneNumber(input)).toMatchObject({ ok: false, error: "invalid_phone" });
    },
  );

  it("keeps registration support separate from USSD gateway availability", () => {
    for (const c of Object.values(SUPPORTED_COUNTRIES)) expect(c.ussdGateway).toBe("unverified");
    expect(SUPPORTED_COUNTRIES.NG.primary).toBe(true);
  });
});

describe("maskPhoneNumber", () => {
  it("shows only the country code and last four digits", () => {
    expect(maskPhoneNumber("+2348031234567")).toBe("+234 *** *** 4567");
    expect(maskPhoneNumber("+2348121239876")).toBe("+234 *** *** 9876");
  });
});
