import { StrKey } from "@stellar/stellar-sdk";
import { z } from "zod";
import { resolveNetworkConfig, type StellarNetworkConfig } from "@/server/stellar/network";

/**
 * Environment validation. Parsing fails fast with the NAMES of bad variables only,
 * never their values, so secrets cannot leak into logs or error pages.
 */

const decimalString = z.string().regex(/^\d+(\.\d{1,7})?$/, "must be a decimal with at most 7 places");
const intFromEnv = (def: number, min: number, max: number) => z.coerce.number().int().min(min).max(max).default(def);

export const envSchema = z
  .object({
    DATABASE_URL: z
      .string()
      .regex(
        /^(postgres(ql)?:\/\/|pglite:)/,
        "must be a postgres:// connection string (Neon), or pglite:<folder> for a local development database",
      ),
    STELLAR_NETWORK: z.enum(["testnet", "public"]).default("testnet"),
    STELLAR_HORIZON_URL: z.url().optional(),
    USDC_ASSET_CODE: z.string().regex(/^[A-Za-z0-9]{1,12}$/).default("USDC"),
    USDC_ISSUER: z
      .string()
      .refine((v) => StrKey.isValidEd25519PublicKey(v), "must be a valid Stellar public key")
      .optional(),
    PLATFORM_FUNDING_SECRET: z
      .string()
      .refine((v) => StrKey.isValidEd25519SecretSeed(v), "must be a valid Stellar secret seed"),
    SIGNER_PROVIDER: z.enum(["dev-testnet"]).default("dev-testnet"),
    DEV_SIGNER_MASTER_KEY: z
      .string()
      .refine((v) => Buffer.from(v, "base64").length === 32, "must be 32 bytes, base64-encoded")
      .optional(),
    WALLET_STARTING_BALANCE_XLM: decimalString
      .refine((v) => Number(v) >= 2, "must be at least 2 XLM (account + USDC trustline reserves + fees)")
      .default("3"),
    PIN_MIN_LENGTH: intFromEnv(4, 4, 6),
    PIN_MAX_LENGTH: intFromEnv(6, 4, 6),
    PIN_MAX_ATTEMPTS: intFromEnv(3, 1, 10),
    PIN_LOCKOUT_MINUTES: intFromEnv(30, 1, 24 * 60),
    USSD_SESSION_TTL_SECONDS: intFromEnv(180, 30, 900),
    /** How long registration waits for the wallet before saying "being set up". Keep under the gateway timeout. */
    USSD_WALLET_WAIT_MS: intFromEnv(8000, 0, 60_000),
    /** Shown in the simulator. Real codes are assigned by the gateway provider. */
    USSD_SERVICE_CODE: z.string().regex(/^\*[\d*]+#$/).default("*384*78#"),
    /** Background job interval: deposit detection and settling pending payments. 0 disables. */
    BACKGROUND_POLL_SECONDS: intFromEnv(20, 0, 3600),
    /** Browser simulator lets anyone pick any phone number, so it defaults to on for Testnet only. */
    SIMULATOR_ENABLED: z.enum(["true", "false"]).optional(),
    /** Shared secret gateways must send (header x-ussd-secret or ?secret=). Webhooks are refused while unset. */
    USSD_WEBHOOK_SECRET: z.string().min(16, "must be at least 16 characters").optional(),
  })
  .superRefine((env, ctx) => {
    if (env.SIGNER_PROVIDER === "dev-testnet" && env.STELLAR_NETWORK !== "testnet") {
      ctx.addIssue({
        code: "custom",
        path: ["SIGNER_PROVIDER"],
        message: "the dev-testnet signer may only be used with STELLAR_NETWORK=testnet",
      });
    }
    if (env.SIGNER_PROVIDER === "dev-testnet" && !env.DEV_SIGNER_MASTER_KEY) {
      ctx.addIssue({ code: "custom", path: ["DEV_SIGNER_MASTER_KEY"], message: "is required by the dev-testnet signer" });
    }
    if (env.PIN_MIN_LENGTH > env.PIN_MAX_LENGTH) {
      ctx.addIssue({ code: "custom", path: ["PIN_MIN_LENGTH"], message: "must not exceed PIN_MAX_LENGTH" });
    }
  });

export interface AppConfig {
  readonly databaseUrl: string;
  readonly stellar: StellarNetworkConfig;
  readonly signerProvider: "dev-testnet";
  readonly wallet: { readonly startingBalanceXlm: string };
  readonly pin: {
    readonly minLength: number;
    readonly maxLength: number;
    readonly maxAttempts: number;
    readonly lockoutMinutes: number;
  };
  readonly jobs: { readonly pollSeconds: number };
  readonly ussd: {
    readonly sessionTtlSeconds: number;
    readonly walletWaitMs: number;
    readonly serviceCode: string;
    readonly simulatorEnabled: boolean;
  };
}

/** Secrets are parsed here but only handed out through `@/server/config/secrets`. */
export interface AppSecrets {
  readonly platformFundingSecret: string;
  readonly devSignerMasterKey: Buffer | null;
  readonly ussdWebhookSecret: string | null;
}

export class EnvValidationError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Invalid environment configuration:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    this.name = "EnvValidationError";
  }
}

type EnvSource = Record<string, string | undefined>;

export function parseEnv(source: EnvSource): { config: AppConfig; secrets: AppSecrets } {
  // Treat empty strings as unset so `.env` templates with blank values behave predictably.
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== undefined && v !== ""));
  const result = envSchema.safeParse(cleaned);
  if (!result.success) {
    throw new EnvValidationError(result.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`));
  }
  const env = result.data;
  return {
    config: {
      databaseUrl: env.DATABASE_URL,
      stellar: resolveNetworkConfig(env.STELLAR_NETWORK, {
        horizonUrl: env.STELLAR_HORIZON_URL,
        usdcCode: env.USDC_ASSET_CODE,
        usdcIssuer: env.USDC_ISSUER,
      }),
      signerProvider: env.SIGNER_PROVIDER,
      wallet: { startingBalanceXlm: env.WALLET_STARTING_BALANCE_XLM },
      pin: {
        minLength: env.PIN_MIN_LENGTH,
        maxLength: env.PIN_MAX_LENGTH,
        maxAttempts: env.PIN_MAX_ATTEMPTS,
        lockoutMinutes: env.PIN_LOCKOUT_MINUTES,
      },
      jobs: { pollSeconds: env.BACKGROUND_POLL_SECONDS },
      ussd: {
        sessionTtlSeconds: env.USSD_SESSION_TTL_SECONDS,
        walletWaitMs: env.USSD_WALLET_WAIT_MS,
        serviceCode: env.USSD_SERVICE_CODE,
        simulatorEnabled: env.SIMULATOR_ENABLED ? env.SIMULATOR_ENABLED === "true" : env.STELLAR_NETWORK === "testnet",
      },
    },
    secrets: {
      platformFundingSecret: env.PLATFORM_FUNDING_SECRET,
      devSignerMasterKey: env.DEV_SIGNER_MASTER_KEY ? Buffer.from(env.DEV_SIGNER_MASTER_KEY, "base64") : null,
      ussdWebhookSecret: env.USSD_WEBHOOK_SECRET ?? null,
    },
  };
}

let cached: { config: AppConfig; secrets: AppSecrets } | null = null;

/** @internal Shared by `getConfig` and `@/server/config/secrets`. */
export function loadProcessEnv(): { config: AppConfig; secrets: AppSecrets } {
  cached ??= parseEnv(process.env);
  return cached;
}

/** Non-secret application configuration. Safe to pass around server code. */
export function getConfig(): AppConfig {
  return loadProcessEnv().config;
}

/** The gateway webhook secret, for the USSD route only. Not part of `AppConfig`. */
export function getUssdWebhookSecret(): string | null {
  return loadProcessEnv().secrets.ussdWebhookSecret;
}
