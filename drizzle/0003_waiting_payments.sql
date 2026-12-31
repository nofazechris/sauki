CREATE TYPE "public"."waiting_payment_status" AS ENUM('waiting', 'claimed', 'returned');--> statement-breakpoint
CREATE TABLE "reserved_wallets" (
	"phone_number" text PRIMARY KEY NOT NULL,
	"stellar_public_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reserved_wallets_stellar_public_key_unique" UNIQUE("stellar_public_key")
);
--> statement-breakpoint
CREATE TABLE "waiting_payments" (
	"transaction_id" uuid PRIMARY KEY NOT NULL,
	"recipient_phone" text NOT NULL,
	"balance_id" text NOT NULL,
	"status" "waiting_payment_status" DEFAULT 'waiting' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"settle_hash" text,
	"settle_as" "waiting_payment_status",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "waiting_payments_balance_id_unique" UNIQUE("balance_id")
);
--> statement-breakpoint
ALTER TABLE "waiting_payments" ADD CONSTRAINT "waiting_payments_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "waiting_payments_phone_idx" ON "waiting_payments" USING btree ("recipient_phone","status");--> statement-breakpoint
CREATE INDEX "waiting_payments_expires_idx" ON "waiting_payments" USING btree ("status","expires_at");