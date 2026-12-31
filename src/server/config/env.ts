import { StrKey } from "@stellar/stellar-sdk";
import { z } from "zod";
import type { AccessConfig } from "@/server/beta/access";
import type { PaymentLimits } from "@/server/payments/limits";
import { normalizePhoneNumber } from "@/server/phone/normalize";
import { resolveNetworkConfig, type StellarNetworkConfig } from "@/server/stellar/network";

/**
 * Environment validation. Parsing fails fast with the NAMES of bad variables only,
 * never their values, so secrets cannot leak into logs or error pages.
 */

/** The exact value MAINNET_KEY_RISK_ACCEPTED must have for the server-encrypted signer on mainnet. */
export const MAINNET_RISK_PHRASE = "keys-encrypted-on-server";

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
    /** Funding account key in the environment. Not allowed on mainnet: use GCP_KMS_PLATFORM_KEY_VERSION. */
    PLATFORM_FUNDING_SECRET: z
      .string()
      .refine((v) => StrKey.isValidEd25519SecretSeed(v), "must be a valid Stellar secret seed")
      .optional(),
    SIGNER_PROVIDER: z.enum(["dev-testnet", "gcp-kms", "server-encrypted"]).default("dev-testnet"),
    /** server-encrypted signer: 32 bytes, base64. Must differ from DEV_SIGNER_MASTER_KEY. */
    SERVER_SIGNER_MASTER_KEY: z
      .string()
      .refine((v) => Buffer.from(v, "base64").length === 32, "must be 32 bytes, base64-encoded")
      .optional(),
    /** Written acceptance of the server-encrypted signer's risk on mainnet. See docs/CLOSED-BETA.md. */
    MAINNET_KEY_RISK_ACCEPTED: z.string().optional(),
    /** Cloud KMS key ring for wallet keys: projects/<project>/locations/<location>/keyRings/<ring> */
    GCP_KMS_KEY_RING: z
      .string()
      .regex(/^projects\/[^/]+\/locations\/[^/]+\/keyRings\/[^/]+$/, "must look like projects/<p>/locations/<l>/keyRings/<r>")
      .optional(),
    GCP_KMS_PROTECTION_LEVEL: z.enum(["software", "hsm"]).default("software"),
    /** Funding account held in Cloud KMS: the key VERSION resource name, plus its Stellar address. */
    GCP_KMS_PLATFORM_KEY_VERSION: z
      .string()
      .regex(
        /^projects\/[^/]+\/locations\/[^/]+\/keyRings\/[^/]+\/cryptoKeys\/[^/]+\/cryptoKeyVersions\/\d+$/,
        "must be a full cryptoKeyVersions resource name",
      )
      .optional(),
    PLATFORM_PUBLIC_KEY: z
      .string()
      .refine((v) => StrKey.isValidEd25519PublicKey(v), "must be a valid Stellar public key")
      .optional(),
    /** Optional service-account JSON, base64-encoded. Unset: Application Default Credentials. */
    GCP_CREDENTIALS_JSON_BASE64: z.string().optional(),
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
    /** Private key the demo phone must send (x-simulator-key). Required to turn the simulator on mainnet. */
    SIMULATOR_ACCESS_KEY: z.string().min(16, "must be at least 16 characters").optional(),
    /** Shared secret gateways must send (header x-ussd-secret or ?secret=). Webhooks are refused while unset. */
    USSD_WEBHOOK_SECRET: z.string().min(16, "must be at least 16 characters").optional(),
    /** Closed beta: "invite_only" lets only BETA_INVITED_NUMBERS register. Default: open on testnet, invite_only on mainnet. */
    REGISTRATION_ACCESS: z.enum(["open", "invite_only"]).optional(),
    /** Comma-separated phone numbers allowed to register in invite_only mode (local or +234 format). */
    BETA_INVITED_NUMBERS: z.string().optional(),
    /** Send limits (decimal amounts). Unset means no limit on testnet; mainnet has conservative defaults. "none" disables one. */
    LIMIT_USDC_PER_PAYMENT: z.string().optional(),
    LIMIT_USDC_DAILY: z.string().optional(),
    LIMIT_XLM_PER_PAYMENT: z.string().optional(),
    LIMIT_XLM_DAILY: z.string().optional(),
  })
  .superRefine((env, ctx) => {
    if (env.SIGNER_PROVIDER === "dev-testnet" && env.STELLAR_NETWORK !== "testnet") {
      ctx.addIssue({
        code: "custom",
        path: ["SIGNER_PROVIDER"],
        message: "the dev-testnet signer may only be used with STELLAR_NETWORK=testnet",
      });
    }
    if (env.SIGNER_PROVIDER === "gcp-kms" && !env.GCP_KMS_KEY_RING) {
      ctx.addIssue({ code: "custom", path: ["GCP_KMS_KEY_RING"], message: "is required by the gcp-kms signer" });
    }
    if (env.GCP_KMS_PLATFORM_KEY_VERSION && !env.PLATFORM_PUBLIC_KEY) {
      ctx.addIssue({ code: "custom", path: ["PLATFORM_PUBLIC_KEY"], message: "is required with GCP_KMS_PLATFORM_KEY_VERSION" });
    }
    if (env.GCP_KMS_PLATFORM_KEY_VERSION && env.PLATFORM_FUNDING_SECRET) {
      ctx.addIssue({
        code: "custom",
        path: ["PLATFORM_FUNDING_SECRET"],
        message: "must not be set together with GCP_KMS_PLATFORM_KEY_VERSION (choose one funding signer)",
      });
    }
    if (!env.GCP_KMS_PLATFORM_KEY_VERSION && !env.PLATFORM_FUNDING_SECRET) {
      ctx.addIssue({
        code: "custom",
        path: ["PLATFORM_FUNDING_SECRET"],
        message: "is required unless the funding account is in Cloud KMS (GCP_KMS_PLATFORM_KEY_VERSION)",
      });
    }
    if (env.GCP_CREDENTIALS_JSON_BASE64) {
      try {
        JSON.parse(Buffer.from(env.GCP_CREDENTIALS_JSON_BASE64, "base64").toString("utf8"));
      } catch {
        ctx.addIssue({ code: "custom", path: ["GCP_CREDENTIALS_JSON_BASE64"], message: "must be base64-encoded JSON" });
      }
    }
    if (env.SIGNER_PROVIDER === "server-encrypted") {
      if (!env.SERVER_SIGNER_MASTER_KEY) {
        ctx.addIssue({ code: "custom", path: ["SERVER_SIGNER_MASTER_KEY"], message: "is required by the server-encrypted signer" });
      } else if (env.SERVER_SIGNER_MASTER_KEY === env.DEV_SIGNER_MASTER_KEY) {
        ctx.addIssue({ code: "custom", path: ["SERVER_SIGNER_MASTER_KEY"], message: "must differ from DEV_SIGNER_MASTER_KEY" });
      }
    }
    if (env.SIGNER_PROVIDER === "dev-testnet" && !env.DEV_SIGNER_MASTER_KEY) {
      ctx.addIssue({ code: "custom", path: ["DEV_SIGNER_MASTER_KEY"], message: "is required by the dev-testnet signer" });
    }
    if (env.PIN_MIN_LENGTH > env.PIN_MAX_LENGTH) {
      ctx.addIssue({ code: "custom", path: ["PIN_MIN_LENGTH"], message: "must not exceed PIN_MAX_LENGTH" });
    }
    for (const key of LIMIT_KEYS) {
      const v = env[key];
      if (v !== undefined && v !== "none" && !/^\d{1,12}(\.\d{1,7})?$/.test(v)) {
        ctx.addIssue({ code: "custom", path: [key], message: 'must be a decimal amount or "none"' });
      }
    }
    (env.BETA_INVITED_NUMBERS ?? "")
      .split(/[,;\n]/)
      .map((n) => n.trim())
      .filter(Boolean)
      .forEach((n, i) => {
        if (!normalizePhoneNumber(n, "NG").ok) {
          ctx.addIssue({ code: "custom", path: ["BETA_INVITED_NUMBERS"], message: `entry ${i + 1} is not a valid Nigerian phone number` });
        }
      });
    if (env.STELLAR_NETWORK === "public") {
      // Mainnet moves real money: the safety rails below are not optional there.
      // The demo phone lets its user type any number, so on mainnet it needs a private access
      // key and invite-only sign-up: only the operator can open it, only for invited numbers.
      if (env.SIMULATOR_ENABLED === "true" && !env.SIMULATOR_ACCESS_KEY) {
        ctx.addIssue({
          code: "custom",
          path: ["SIMULATOR_ENABLED"],
          message: "must not be true on mainnet without SIMULATOR_ACCESS_KEY: the browser simulator lets anyone choose any phone number",
        });
      }
      if (env.SIMULATOR_ENABLED === "true" && env.REGISTRATION_ACCESS === "open") {
        ctx.addIssue({
          code: "custom",
          path: ["SIMULATOR_ENABLED"],
          message: "must not be true on mainnet with open registration",
        });
      }
      if (!env.USSD_WEBHOOK_SECRET) {
        ctx.addIssue({ code: "custom", path: ["USSD_WEBHOOK_SECRET"], message: "is required on mainnet" });
      }
      const serverKeys = env.SIGNER_PROVIDER === "server-encrypted";
      if (serverKeys && env.MAINNET_KEY_RISK_ACCEPTED !== MAINNET_RISK_PHRASE) {
        ctx.addIssue({
          code: "custom",
          path: ["MAINNET_KEY_RISK_ACCEPTED"],
          message: `must be "${MAINNET_RISK_PHRASE}" to run the server-encrypted signer on mainnet (see docs/CLOSED-BETA.md)`,
        });
      }
      if (serverKeys && env.REGISTRATION_ACCESS === "open") {
        ctx.addIssue({
          code: "custom",
          path: ["REGISTRATION_ACCESS"],
          message: "must be invite_only on mainnet with the server-encrypted signer",
        });
      }
      if (serverKeys) {
        for (const key of LIMIT_KEYS) {
          const v = env[key] ?? MAINNET_DEFAULT_LIMITS[key];
          const cap = SERVER_SIGNER_LIMIT_CAPS[key];
          if (v === "none" || (/^\d{1,12}(\.\d{1,7})?$/.test(v) && Number(v) > Number(cap))) {
            ctx.addIssue({
              code: "custom",
              path: [key],
              message: `must be set and at most ${cap} on mainnet with the server-encrypted signer`,
            });
          }
        }
      }
      if (env.PLATFORM_FUNDING_SECRET && !serverKeys) {
        ctx.addIssue({
          code: "custom",
          path: ["PLATFORM_FUNDING_SECRET"],
          message:
            "must not be used on mainnet: keep the funding account in Cloud KMS (GCP_KMS_PLATFORM_KEY_VERSION), or use the server-encrypted signer's closed-beta setup",
        });
      }
    }
  });

const LIMIT_KEYS = ["LIMIT_USDC_PER_PAYMENT", "LIMIT_USDC_DAILY", "LIMIT_XLM_PER_PAYMENT", "LIMIT_XLM_DAILY"] as const;

/** Hard ceilings while wallet keys are encrypted on the server (mainnet only). */
const SERVER_SIGNER_LIMIT_CAPS: Record<(typeof LIMIT_KEYS)[number], string> = {
  LIMIT_USDC_PER_PAYMENT: "100",
  LIMIT_USDC_DAILY: "500",
  LIMIT_XLM_PER_PAYMENT: "100",
  LIMIT_XLM_DAILY: "500",
};

/** Conservative closed-beta defaults on mainnet when a limit is not set explicitly. */
const MAINNET_DEFAULT_LIMITS: Record<(typeof LIMIT_KEYS)[number], string> = {
  LIMIT_USDC_PER_PAYMENT: "25",
  LIMIT_USDC_DAILY: "100",
  LIMIT_XLM_PER_PAYMENT: "25",
  LIMIT_XLM_DAILY: "100",
};

export interface AppConfig {
  readonly databaseUrl: string;
  readonly stellar: StellarNetworkConfig;
  readonly signerProvider: "dev-testnet" | "gcp-kms" | "server-encrypted";
  /** The operator accepted the server-encrypted signer's risk on mainnet (MAINNET_KEY_RISK_ACCEPTED). */
  readonly mainnetKeyRiskAccepted: boolean;
  readonly kms: {
    readonly keyRing: string | null;
    readonly protection: "software" | "hsm";
    /** Funding account in KMS; null means it comes from PLATFORM_FUNDING_SECRET. */
    readonly platform: { readonly keyVersionName: string; readonly publicKey: string } | null;
  };
  readonly wallet: { readonly startingBalanceXlm: string };
  readonly pin: {
    readonly minLength: number;
    readonly maxLength: number;
    readonly maxAttempts: number;
    readonly lockoutMinutes: number;
  };
  readonly jobs: { readonly pollSeconds: number };
  readonly access: AccessConfig;
  readonly limits: PaymentLimits;
  /** Sending to numbers that aren't on Sauki yet. Testnet only for now, and only when anyone can join. */
  readonly sendToNewNumbers: boolean;
  readonly ussd: {
    readonly sessionTtlSeconds: number;
    readonly walletWaitMs: number;
    readonly serviceCode: string;
    readonly simulatorEnabled: boolean;
  };
}

/** Secrets are parsed here but only handed out through `@/server/config/secrets`. */
export interface AppSecrets {
  /** null when the funding account is held in Cloud KMS. */
  readonly platformFundingSecret: string | null;
  /** Service-account JSON for Cloud KMS; null means Application Default Credentials. */
  readonly gcpCredentialsJson: string | null;
  readonly devSignerMasterKey: Buffer | null;
  readonly serverSignerMasterKey: Buffer | null;
  readonly ussdWebhookSecret: string | null;
  /** Private key for the browser demo phone; required to use it when set. */
  readonly simulatorAccessKey: string | null;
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
  const mainnet = env.STELLAR_NETWORK === "public";
  const limit = (key: (typeof LIMIT_KEYS)[number]): string | null => {
    const v = env[key] ?? (mainnet ? MAINNET_DEFAULT_LIMITS[key] : undefined);
    return v === undefined || v === "none" ? null : v;
  };
  const invitedNumbers = (env.BETA_INVITED_NUMBERS ?? "")
    .split(/[,;\n]/)
    .map((n) => n.trim())
    .filter(Boolean)
    .map((n) => {
      const r = normalizePhoneNumber(n, "NG");
      return r.ok ? r.e164 : "";
    });
  return {
    config: {
      databaseUrl: env.DATABASE_URL,
      stellar: resolveNetworkConfig(env.STELLAR_NETWORK, {
        horizonUrl: env.STELLAR_HORIZON_URL,
        usdcCode: env.USDC_ASSET_CODE,
        usdcIssuer: env.USDC_ISSUER,
      }),
      signerProvider: env.SIGNER_PROVIDER,
      mainnetKeyRiskAccepted: env.MAINNET_KEY_RISK_ACCEPTED === MAINNET_RISK_PHRASE,
      kms: {
        keyRing: env.GCP_KMS_KEY_RING ?? null,
        protection: env.GCP_KMS_PROTECTION_LEVEL,
        platform:
          env.GCP_KMS_PLATFORM_KEY_VERSION && env.PLATFORM_PUBLIC_KEY
            ? { keyVersionName: env.GCP_KMS_PLATFORM_KEY_VERSION, publicKey: env.PLATFORM_PUBLIC_KEY }
            : null,
      },
      wallet: { startingBalanceXlm: env.WALLET_STARTING_BALANCE_XLM },
      pin: {
        minLength: env.PIN_MIN_LENGTH,
        maxLength: env.PIN_MAX_LENGTH,
        maxAttempts: env.PIN_MAX_ATTEMPTS,
        lockoutMinutes: env.PIN_LOCKOUT_MINUTES,
      },
      jobs: { pollSeconds: env.BACKGROUND_POLL_SECONDS },
      access: {
        mode: env.REGISTRATION_ACCESS ?? (mainnet ? "invite_only" : "open"),
        invitedNumbers: [...new Set(invitedNumbers)],
      },
      sendToNewNumbers: !mainnet && (env.REGISTRATION_ACCESS ?? "open") === "open",
      limits: {
        USDC: { perPayment: limit("LIMIT_USDC_PER_PAYMENT"), daily: limit("LIMIT_USDC_DAILY") },
        XLM: { perPayment: limit("LIMIT_XLM_PER_PAYMENT"), daily: limit("LIMIT_XLM_DAILY") },
      },
      ussd: {
        sessionTtlSeconds: env.USSD_SESSION_TTL_SECONDS,
        walletWaitMs: env.USSD_WALLET_WAIT_MS,
        serviceCode: env.USSD_SERVICE_CODE,
        simulatorEnabled: env.SIMULATOR_ENABLED ? env.SIMULATOR_ENABLED === "true" : env.STELLAR_NETWORK === "testnet",
      },
    },
    secrets: {
      platformFundingSecret: env.PLATFORM_FUNDING_SECRET ?? null,
      gcpCredentialsJson: env.GCP_CREDENTIALS_JSON_BASE64
        ? Buffer.from(env.GCP_CREDENTIALS_JSON_BASE64, "base64").toString("utf8")
        : null,
      devSignerMasterKey: env.DEV_SIGNER_MASTER_KEY ? Buffer.from(env.DEV_SIGNER_MASTER_KEY, "base64") : null,
      serverSignerMasterKey: env.SERVER_SIGNER_MASTER_KEY ? Buffer.from(env.SERVER_SIGNER_MASTER_KEY, "base64") : null,
      ussdWebhookSecret: env.USSD_WEBHOOK_SECRET ?? null,
      simulatorAccessKey: env.SIMULATOR_ACCESS_KEY ?? null,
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

export function getSimulatorAccessKey(): string | null {
  return loadProcessEnv().secrets.simulatorAccessKey;
}
