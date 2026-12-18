import { describe, expect, it } from "vitest";
import { sharedSecretMatches } from "@/server/auth/shared-secret";

describe("sharedSecretMatches", () => {
  const secret = "a-private-demo-key-0123456789";

  it("accepts only the exact secret", () => {
    expect(sharedSecretMatches(secret, secret)).toBe(true);
    expect(sharedSecretMatches(secret, `${secret}x`)).toBe(false);
    expect(sharedSecretMatches(secret, secret.slice(0, -1))).toBe(false);
    expect(sharedSecretMatches(secret, secret.toUpperCase())).toBe(false);
  });

  it("refuses a missing or empty secret", () => {
    expect(sharedSecretMatches(secret, null)).toBe(false);
    expect(sharedSecretMatches(secret, "")).toBe(false);
  });
});
