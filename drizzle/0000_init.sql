CREATE TYPE "public"."account_status" AS ENUM('pending_wallet', 'active', 'locked', 'suspended');--> statement-breakpoint
CREATE TYPE "public"."provisioning_status" AS ENUM('pending', 'active', 'failed');--> statement-breakpoint
CREATE TYPE "public"."stellar_network" AS ENUM('testnet', 'public');--> statement-breakpoint
CREATE TYPE "public"."transaction_status" AS ENUM('pending', 'successful', 'failed');--> statement-breakpoint
CREATE TYPE "public"."transaction_type" AS ENUM('send_phone', 'send_external', 'deposit');--> statement-breakpoint
CREATE TABLE "audit_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"event_type" text NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dev_signer_keys" (
	"public_key" text PRIMARY KEY NOT NULL,
	"encrypted_secret" text NOT NULL,
	"key_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"recipient_user_id" uuid,
	"transaction_type" "transaction_type" NOT NULL,
	"asset_code" text NOT NULL,
	"asset_issuer" text,
	"amount" numeric(20, 7) NOT NULL,
	"source_address" text,
	"destination_address" text,
	"stellar_transaction_hash" text,
	"stellar_operation_id" text,
	"status" "transaction_status" DEFAULT 'pending' NOT NULL,
	"failure_reason" text,
	"idempotency_key" text,
	"submitted_at" timestamp with time zone,
	"confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transactions_amount_positive_ck" CHECK ("transactions"."amount" > 0),
	CONSTRAINT "transactions_asset_issuer_ck" CHECK (("transactions"."asset_code" = 'XLM' AND "transactions"."asset_issuer" IS NULL) OR ("transactions"."asset_code" <> 'XLM' AND "transactions"."asset_issuer" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"phone_number" text NOT NULL,
	"country_code" text NOT NULL,
	"pin_hash" text NOT NULL,
	"stellar_public_key" text,
	"account_status" "account_status" DEFAULT 'pending_wallet' NOT NULL,
	"failed_pin_attempts" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_phone_e164_ck" CHECK ("users"."phone_number" ~ '^\+[1-9][0-9]{6,14}$'),
	CONSTRAINT "users_failed_pin_attempts_ck" CHECK ("users"."failed_pin_attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "ussd_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"session_id" text NOT NULL,
	"phone_number" text NOT NULL,
	"user_id" uuid,
	"current_state" text NOT NULL,
	"session_data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wallets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"stellar_public_key" text NOT NULL,
	"network" "stellar_network" NOT NULL,
	"provisioning_status" "provisioning_status" DEFAULT 'pending' NOT NULL,
	"last_error" text,
	"deposit_cursor" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_recipient_user_id_users_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ussd_sessions" ADD CONSTRAINT "ussd_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallets" ADD CONSTRAINT "wallets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_events_user_created_idx" ON "audit_events" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "transactions_user_idempotency_uq" ON "transactions" USING btree ("user_id","idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "transactions_operation_id_uq" ON "transactions" USING btree ("stellar_operation_id");--> statement-breakpoint
CREATE INDEX "transactions_user_created_idx" ON "transactions" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "transactions_recipient_created_idx" ON "transactions" USING btree ("recipient_user_id","created_at");--> statement-breakpoint
CREATE INDEX "transactions_hash_idx" ON "transactions" USING btree ("stellar_transaction_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "users_phone_number_uq" ON "users" USING btree ("phone_number");--> statement-breakpoint
CREATE UNIQUE INDEX "users_stellar_public_key_uq" ON "users" USING btree ("stellar_public_key");--> statement-breakpoint
CREATE UNIQUE INDEX "ussd_sessions_provider_session_uq" ON "ussd_sessions" USING btree ("provider","session_id");--> statement-breakpoint
CREATE INDEX "ussd_sessions_expires_idx" ON "ussd_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "wallets_user_id_uq" ON "wallets" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "wallets_stellar_public_key_uq" ON "wallets" USING btree ("stellar_public_key");