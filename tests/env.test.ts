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

describe("closed-beta settings", () => {
  it("leaves Testnet open with no send limits by default", () => {
    const { config } = parseEnv(base);
    expect(config.access).toEqual({ mode: "open", invitedNumbers: [] });
    expect(config.limits).toEqual({ USDC: { perPayment: null, daily: null }, XLM: { perPayment: null, daily: null } });
  });

  it("normalises the invite list and parses limits, with \"none\" meaning no limit", () => {
    const { config } = parseEnv({
      ...base,
      REGISTRATION_ACCESS: "invite_only",
      BETA_INVITED_NUMBERS: "0803 123 4567, +2348121239876;08031234567",
      LIMIT_USDC_PER_PAYMENT: "25",
      LIMIT_USDC_DAILY: "100.5",
      LIMIT_XLM_DAILY: "none",
    });
    expect(config.access).toEqual({ mode: "invite_only", invitedNumbers: ["+2348031234567", "+2348121239876"] });
    expect(config.limits.USDC).toEqual({ perPayment: "25", daily: "100.5" });
    expect(config.limits.XLM).toEqual({ perPayment: null, daily: null });
  });

  it("rejects bad invite numbers and bad limits", () => {
    expect(() => parseEnv({ ...base, BETA_INVITED_NUMBERS: "08031234567, +447400123456" })).toThrow(/entry 2 is not a valid Nigerian/);
    expect(() => parseEnv({ ...base, LIMIT_USDC_DAILY: "-5" })).toThrow(/LIMIT_USDC_DAILY/);
  });

  it("on mainnet, refuses the browser simulator and requires the gateway secret", () => {
    try {
      parseEnv({ ...base, STELLAR_NETWORK: "public", SIMULATOR_ENABLED: "true" });
      expect.unreachable();
    } catch (err) {
      const problems = (err as EnvValidationError).problems.join("\n");
      expect(problems).toMatch(/SIMULATOR_ENABLED: must not be true on mainnet/);
      expect(problems).toMatch(/USSD_WEBHOOK_SECRET: is required on mainnet/);
      // And the Testnet-only signer still blocks mainnet until a production signer exists.
      expect(problems).toMatch(/dev-testnet signer may only be used/);
    }
  });
});
