import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * AES-256-GCM envelope for dev-signer secrets: `v1.<iv>.<tag>.<ciphertext>` (base64url).
 * The public key is used as additional authenticated data, so a ciphertext copied onto
 * another key's row fails to decrypt.
 */
const VERSION = "v1";

export function encryptSecret(secret: string, masterKey: Buffer, publicKey: string): string {
  assertKey(masterKey);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", masterKey, iv);
  cipher.setAAD(Buffer.from(publicKey, "utf8"));
  const ct = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return [VERSION, iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ct.toString("base64url")].join(
    ".",
  );
}

export function decryptSecret(envelope: string, masterKey: Buffer, publicKey: string): string {
  assertKey(masterKey);
  const [version, iv, tag, ct] = envelope.split(".");
  if (version !== VERSION || !iv || !tag || !ct) throw new Error("Unsupported key envelope");
  const decipher = createDecipheriv("aes-256-gcm", masterKey, Buffer.from(iv, "base64url"));
  decipher.setAAD(Buffer.from(publicKey, "utf8"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ct, "base64url")), decipher.final()]).toString("utf8");
}

function assertKey(key: Buffer): void {
  if (key.length !== 32) throw new Error("Master key must be 32 bytes");
}
