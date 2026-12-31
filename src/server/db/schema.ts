import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/*
 * Schema for PRD §16. Rules enforced here:
 *  - No plaintext PINs or private keys anywhere. `pin_hash` holds an Argon2id hash.
 *  - `dev_signer_keys` is owned by the Testnet-only dev signer and holds AES-256-GCM ciphertext.
 *  - Balances are NOT stored: Stellar is the source of truth (PRD §11).
 */

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export const accountStatus = pgEnum("account_status", ["pending_wallet", "active", "locked", "suspended"]);
export const provisioningStatus = pgEnum("provisioning_status", ["pending", "active", "failed"]);
export const stellarNetwork = pgEnum("stellar_network", ["testnet", "public"]);
export const transactionType = pgEnum("transaction_type", ["send_phone", "send_external", "deposit"]);
export const transactionStatus = pgEnum("transaction_status", ["pending", "successful", "failed"]);
export const waitingStatus = pgEnum("waiting_payment_status", ["waiting", "claimed", "returned"]);

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** E.164, e.g. +2348012345678 */
    phoneNumber: text("phone_number").notNull(),
    /** ISO 3166-1 alpha-2, e.g. NG */
    countryCode: text("country_code").notNull(),
    pinHash: text("pin_hash").notNull(),
    stellarPublicKey: text("stellar_public_key"),
    accountStatus: accountStatus("account_status").notNull().default("pending_wallet"),
    failedPinAttempts: integer("failed_pin_attempts").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("users_phone_number_uq").on(t.phoneNumber),
    uniqueIndex("users_stellar_public_key_uq").on(t.stellarPublicKey),
    check("users_phone_e164_ck", sql`${t.phoneNumber} ~ '^\\+[1-9][0-9]{6,14}$'`),
    check("users_failed_pin_attempts_ck", sql`${t.failedPinAttempts} >= 0`),
  ],
);

export const wallets = pgTable(
  "wallets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    stellarPublicKey: text("stellar_public_key").notNull(),
    network: stellarNetwork("network").notNull(),
    provisioningStatus: provisioningStatus("provisioning_status").notNull().default("pending"),
    /** Short, non-sensitive failure code for retry/diagnostics. */
    lastError: text("last_error"),
    /** Horizon paging token of the last processed incoming payment (deposit monitor). */
    depositCursor: text("deposit_cursor"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("wallets_user_id_uq").on(t.userId),
    uniqueIndex("wallets_stellar_public_key_uq").on(t.stellarPublicKey),
  ],
);

export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Owner of the record: the sender for outgoing payments, the receiver for deposits. */
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    recipientUserId: uuid("recipient_user_id").references(() => users.id, { onDelete: "restrict" }),
    transactionType: transactionType("transaction_type").notNull(),
    assetCode: text("asset_code").notNull(),
    /** NULL only for native XLM. */
    assetIssuer: text("asset_issuer"),
    amount: numeric("amount", { precision: 20, scale: 7 }).notNull(),
    sourceAddress: text("source_address"),
    destinationAddress: text("destination_address"),
    stellarTransactionHash: text("stellar_transaction_hash"),
    /** Horizon operation id; dedupes deposits detected more than once. */
    stellarOperationId: text("stellar_operation_id"),
    status: transactionStatus("status").notNull().default("pending"),
    failureReason: text("failure_reason"),
    idempotencyKey: text("idempotency_key"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("transactions_user_idempotency_uq").on(t.userId, t.idempotencyKey),
    uniqueIndex("transactions_operation_id_uq").on(t.stellarOperationId),
    index("transactions_user_created_idx").on(t.userId, t.createdAt),
    index("transactions_recipient_created_idx").on(t.recipientUserId, t.createdAt),
    index("transactions_hash_idx").on(t.stellarTransactionHash),
    check("transactions_amount_positive_ck", sql`${t.amount} > 0`),
    check(
      "transactions_asset_issuer_ck",
      sql`(${t.assetCode} = 'XLM' AND ${t.assetIssuer} IS NULL) OR (${t.assetCode} <> 'XLM' AND ${t.assetIssuer} IS NOT NULL)`,
    ),
  ],
);

/**
 * The Stellar address set aside for a phone number that isn't on Sauki yet, so money can be sent
 * to it on the ledger before its owner joins. Registration then gives them this same address.
 */
export const reservedWallets = pgTable("reserved_wallets", {
  /** E.164 */
  phoneNumber: text("phone_number").primaryKey(),
  stellarPublicKey: text("stellar_public_key").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Payments sent to a number that wasn't on Sauki: held by Stellar as a claimable balance until
 * the owner joins, or until `expires_at`, after which only the sender can take it back.
 * Sender, asset and amount are on the transaction.
 */
export const waitingPayments = pgTable(
  "waiting_payments",
  {
    transactionId: uuid("transaction_id")
      .primaryKey()
      .references(() => transactions.id, { onDelete: "restrict" }),
    recipientPhone: text("recipient_phone").notNull(),
    /** Stellar claimable balance id. */
    balanceId: text("balance_id").notNull().unique(),
    status: waitingStatus("status").notNull().default("waiting"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    /** Claim or return in progress: its hash, stored before it is submitted, and what it will become. */
    settleHash: text("settle_hash"),
    settleAs: waitingStatus("settle_as"),
    ...timestamps,
  },
  (t) => [index("waiting_payments_phone_idx").on(t.recipientPhone, t.status), index("waiting_payments_expires_idx").on(t.status, t.expiresAt)],
);

export const ussdSessions = pgTable(
  "ussd_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Gateway adapter name, e.g. "simulator". Session ids are only unique per provider. */
    provider: text("provider").notNull(),
    sessionId: text("session_id").notNull(),
    phoneNumber: text("phone_number").notNull(),
    /** Set once the PIN has been verified in this session. */
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    currentState: text("current_state").notNull(),
    /** Menu context only. NEVER PINs or keys (PRD §16). */
    sessionData: jsonb("session_data").$type<Record<string, unknown>>().notNull().default({}),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("ussd_sessions_provider_session_uq").on(t.provider, t.sessionId),
    index("ussd_sessions_expires_idx").on(t.expiresAt),
  ],
);

export const auditEvents = pgTable(
  "audit_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    eventType: text("event_type").notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_events_user_created_idx").on(t.userId, t.createdAt)],
);

/** Encrypted wallet key store: AES-256-GCM ciphertext only, never a plaintext key. */
function encryptedKeyTable<N extends string>(name: N) {
  return pgTable(name, {
    publicKey: text("public_key").primaryKey(),
    encryptedSecret: text("encrypted_secret").notNull(),
    keyVersion: integer("key_version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  });
}

/**
 * TESTNET-ONLY development signer key store, wrapped with DEV_SIGNER_MASTER_KEY, which never
 * lives in the database.
 */
export const devSignerKeys = encryptedKeyTable("dev_signer_keys");

/**
 * Mainnet closed-beta key store for the server-encrypted signer, wrapped with
 * SERVER_SIGNER_MASTER_KEY (a different key from the dev signer's, held only in the host's
 * secret settings). A separate table, so Testnet and mainnet keys can never mix.
 */
export const serverSignerKeys = encryptedKeyTable("server_signer_keys");

export type EncryptedKeyTable = typeof devSignerKeys | typeof serverSignerKeys;

/**
 * Google Cloud KMS signer key index. Holds NO key material: only which KMS key version
 * signs for which Stellar account. The private keys stay inside Cloud KMS.
 */
export const kmsSignerKeys = pgTable("kms_signer_keys", {
  publicKey: text("public_key").primaryKey(),
  keyVersionName: text("key_version_name").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type User = typeof users.$inferSelect;
export type Wallet = typeof wallets.$inferSelect;
export type TransactionRecord = typeof transactions.$inferSelect;
export type UssdSession = typeof ussdSessions.$inferSelect;
export type AuditEvent = typeof auditEvents.$inferSelect;
