import { randomBytes } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { EnvValidationError, parseEnv } from "@/server/config/env";
import { USDC_ISSUERS } from "@/server/stellar/network";

const fundingSecret = Keypair.random().secret();
const base = {
  DATABASE_URL: "postgresql://user:pass@ep-example.neon.tech/db?sslmode=require",
  PLATFORM_FUNDING_SECRET: fundingSecret,
  DEV_SIGNER_MASTER_KEY: randomBytes(32).toString("base64"),
};

describe("parseEnv", () => {
  it("applies Testnet defaults, including Circle's Testnet USDC issuer", () => {
    const { config, secrets } = parseEnv(base);
    expect(config.stellar.network).toBe("testnet");
    expect(config.stellar.horizonUrl).toBe("https://horizon-testnet.stellar.org");
    expect(config.stellar.usdc).toEqual({ code: "USDC", issuer: USDC_ISSUERS.testnet });
    expect(config.signerProvider).toBe("dev-testnet");
    expect(config.pin).toEqual({ minLength: 4, maxLength: 6, maxAttempts: 3, lockoutMinutes: 30 });
    expect(secrets.devSignerMasterKey?.length).toBe(32);
  });

  it("keeps secrets out of the non-secret config object", () => {
    const { config } = parseEnv(base);
    expect(JSON.stringify(config)).not.toContain(fundingSecret);
    expect(JSON.stringify(config)).not.toContain(base.DEV_SIGNER_MASTER_KEY);
  });

  it("refuses the dev signer on the public network", () => {
    expect(() => parseEnv({ ...base, STELLAR_NETWORK: "public" })).toThrow(/dev-testnet signer may only be used/);
  });

  it("reports variable names but never secret values", () => {
    try {
      parseEnv({ ...base, PLATFORM_FUNDING_SECRET: "SNOTAREALSECRETBUTSHOULDNOTBEECHOED", DEV_SIGNER_MASTER_KEY: "c2hvcnQ=" });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(EnvValidationError);
      const message = (err as Error).message;
      expect(message).toContain("PLATFORM_FUNDING_SECRET");
      expect(message).toContain("DEV_SIGNER_MASTER_KEY");
      expect(message).not.toContain("SNOTAREALSECRET");
      expect(message).not.toContain("c2hvcnQ=");
    }
  });

  it("treats blank values as unset and requires the database URL", () => {
    expect(() => parseEnv({ ...base, DATABASE_URL: "" })).toThrow(/DATABASE_URL/);
  });

  it("rejects a starting balance too small for account and trustline reserves", () => {
    expect(() => parseEnv({ ...base, WALLET_STARTING_BALANCE_XLM: "1.5" })).toThrow(/WALLET_STARTING_BALANCE_XLM/);
  });

  it("rejects an inverted PIN length policy", () => {
    expect(() => parseEnv({ ...base, PIN_MIN_LENGTH: "6", PIN_MAX_LENGTH: "4" })).toThrow(/PIN_MIN_LENGTH/);
  });
});
