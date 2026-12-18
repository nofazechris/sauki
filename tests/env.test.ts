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

describe("Google Cloud KMS settings", () => {
  const ring = "projects/sauki/locations/europe-west1/keyRings/sauki";
  const platformVersion = `${ring}/cryptoKeys/sauki-funding/cryptoKeyVersions/1`;
  const platformPk = Keypair.random().publicKey();
  const mainnet = {
    DATABASE_URL: base.DATABASE_URL,
    STELLAR_NETWORK: "public",
    SIGNER_PROVIDER: "gcp-kms",
    GCP_KMS_KEY_RING: ring,
    GCP_KMS_PLATFORM_KEY_VERSION: platformVersion,
    PLATFORM_PUBLIC_KEY: platformPk,
    USSD_WEBHOOK_SECRET: "a-long-gateway-secret-value",
  };

  it("accepts a full mainnet closed-beta configuration with no keys in the environment", () => {
    const { config, secrets } = parseEnv(mainnet);
    expect(config.signerProvider).toBe("gcp-kms");
    expect(config.kms).toEqual({
      keyRing: ring,
      protection: "software",
      platform: { keyVersionName: platformVersion, publicKey: platformPk },
    });
    expect(secrets.platformFundingSecret).toBeNull();
    expect(config.access.mode).toBe("invite_only");
    expect(config.ussd.simulatorEnabled).toBe(false);
  });

  it("requires a key ring for the KMS signer", () => {
    expect(() => parseEnv({ ...base, SIGNER_PROVIDER: "gcp-kms" })).toThrow(/GCP_KMS_KEY_RING: is required/);
    expect(() => parseEnv({ ...base, SIGNER_PROVIDER: "gcp-kms", GCP_KMS_KEY_RING: "my-ring" })).toThrow(/GCP_KMS_KEY_RING/);
  });

  it("refuses a funding secret in the environment on mainnet", () => {
    expect(() => parseEnv({ ...mainnet, GCP_KMS_PLATFORM_KEY_VERSION: "", PLATFORM_FUNDING_SECRET: fundingSecret })).toThrow(
      /must not be used on mainnet/,
    );
  });

  it("needs exactly one funding signer", () => {
    const { PLATFORM_FUNDING_SECRET: _drop, ...noFunding } = base;
    void _drop;
    expect(() => parseEnv(noFunding)).toThrow(/PLATFORM_FUNDING_SECRET: is required unless/);
    expect(() =>
      parseEnv({ ...base, GCP_KMS_PLATFORM_KEY_VERSION: platformVersion, PLATFORM_PUBLIC_KEY: platformPk }),
    ).toThrow(/must not be set together/);
  });
});

describe("server-encrypted signer settings (mainnet closed beta without KMS)", () => {
  const serverKey = randomBytes(32).toString("base64");
  const mainnet = {
    DATABASE_URL: base.DATABASE_URL,
    STELLAR_NETWORK: "public",
    SIGNER_PROVIDER: "server-encrypted",
    SERVER_SIGNER_MASTER_KEY: serverKey,
    PLATFORM_FUNDING_SECRET: fundingSecret,
    MAINNET_KEY_RISK_ACCEPTED: "keys-encrypted-on-server",
    USSD_WEBHOOK_SECRET: "a-long-gateway-secret-value",
  };

  it("accepts the closed-beta setup with written risk acceptance, invite-only and default limits", () => {
    const { config, secrets } = parseEnv(mainnet);
    expect(config.signerProvider).toBe("server-encrypted");
    expect(config.mainnetKeyRiskAccepted).toBe(true);
    expect(config.access.mode).toBe("invite_only");
    expect(config.limits.USDC).toEqual({ perPayment: "25", daily: "100" });
    expect(config.ussd.simulatorEnabled).toBe(false);
    expect(secrets.serverSignerMasterKey?.length).toBe(32);
    expect(JSON.stringify(config)).not.toContain(serverKey);
  });

  it("refuses mainnet without the exact risk acceptance", () => {
    expect(() => parseEnv({ ...mainnet, MAINNET_KEY_RISK_ACCEPTED: "" })).toThrow(/MAINNET_KEY_RISK_ACCEPTED/);
    expect(() => parseEnv({ ...mainnet, MAINNET_KEY_RISK_ACCEPTED: "yes" })).toThrow(/MAINNET_KEY_RISK_ACCEPTED/);
  });

  it("refuses open registration, removed limits and limits above the caps on mainnet", () => {
    expect(() => parseEnv({ ...mainnet, REGISTRATION_ACCESS: "open" })).toThrow(/REGISTRATION_ACCESS: must be invite_only/);
    expect(() => parseEnv({ ...mainnet, LIMIT_XLM_DAILY: "none" })).toThrow(/LIMIT_XLM_DAILY: must be set and at most 500/);
    expect(() => parseEnv({ ...mainnet, LIMIT_USDC_PER_PAYMENT: "100.0000001" })).toThrow(/LIMIT_USDC_PER_PAYMENT/);
    expect(parseEnv({ ...mainnet, LIMIT_USDC_PER_PAYMENT: "100", LIMIT_USDC_DAILY: "500" }).config.limits.USDC).toEqual({
      perPayment: "100",
      daily: "500",
    });
  });

  it("needs its own master key, different from the Testnet signer's", () => {
    expect(() => parseEnv({ ...mainnet, SERVER_SIGNER_MASTER_KEY: "" })).toThrow(/SERVER_SIGNER_MASTER_KEY: is required/);
    expect(() =>
      parseEnv({ ...mainnet, STELLAR_NETWORK: "testnet", DEV_SIGNER_MASTER_KEY: serverKey }),
    ).toThrow(/must differ from DEV_SIGNER_MASTER_KEY/);
  });

  it("keeps the browser simulator off on mainnet unless it has a private access key", () => {
    expect(() => parseEnv({ ...mainnet, SIMULATOR_ENABLED: "true" })).toThrow(/SIMULATOR_ENABLED: must not be true on mainnet without SIMULATOR_ACCESS_KEY/);
    expect(() => parseEnv({ ...mainnet, SIMULATOR_ENABLED: "true", SIMULATOR_ACCESS_KEY: "short" })).toThrow(/SIMULATOR_ACCESS_KEY/);
    const accessKey = "a-private-demo-key-0123456789";
    const { config, secrets } = parseEnv({ ...mainnet, SIMULATOR_ENABLED: "true", SIMULATOR_ACCESS_KEY: accessKey });
    expect(config.ussd.simulatorEnabled).toBe(true);
    expect(secrets.simulatorAccessKey).toBe(accessKey);
    expect(JSON.stringify(config)).not.toContain(accessKey);
    expect(() =>
      parseEnv({ ...mainnet, SIMULATOR_ENABLED: "true", SIMULATOR_ACCESS_KEY: accessKey, REGISTRATION_ACCESS: "open" }),
    ).toThrow(/SIMULATOR_ENABLED: must not be true on mainnet with open registration/);
  });
});

