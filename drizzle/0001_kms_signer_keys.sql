CREATE TABLE "kms_signer_keys" (
	"public_key" text PRIMARY KEY NOT NULL,
	"key_version_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "kms_signer_keys_key_version_name_unique" UNIQUE("key_version_name")
);
