/**
 * Prints the Stellar address of a Cloud KMS Ed25519 key version, e.g. the funding account:
 *   npm run kms:address -- projects/<p>/locations/<l>/keyRings/<r>/cryptoKeys/<k>/cryptoKeyVersions/1
 * Put the result in PLATFORM_PUBLIC_KEY. Uses Application Default Credentials
 * (`gcloud auth application-default login`), or GCP_CREDENTIALS_JSON_BASE64.
 * Reads only the public key; it cannot sign anything.
 */
import { existsSync } from "node:fs";
import { stellarAddressFromPem } from "@/server/signing/gcp-kms";
import { GoogleKmsApi } from "@/server/signing/gcp-kms-client";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const name = process.argv[2] ?? process.env.GCP_KMS_PLATFORM_KEY_VERSION;
if (!name || !/\/cryptoKeyVersions\/\d+$/.test(name)) {
  console.error("Usage: npm run kms:address -- <full cryptoKeyVersions resource name>");
  process.exit(1);
}
const b64 = process.env.GCP_CREDENTIALS_JSON_BASE64;
const kms = new GoogleKmsApi(b64 ? Buffer.from(b64, "base64").toString("utf8") : null);
kms.getPublicKeyPem(name).then(
  (pem) => console.log(stellarAddressFromPem(pem)),
  (err: unknown) => {
    console.error(`Could not read the key: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  },
);
