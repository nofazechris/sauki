CREATE TABLE "server_signer_keys" (
	"public_key" text PRIMARY KEY NOT NULL,
	"encrypted_secret" text NOT NULL,
	"key_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
