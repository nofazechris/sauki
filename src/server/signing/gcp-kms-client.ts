import { KeyManagementServiceClient } from "@google-cloud/kms";
import type { KmsApi, KmsProtectionLevel } from "@/server/signing/gcp-kms";

/**
 * The real Cloud KMS calls. Credentials come from Application Default Credentials (the
 * GOOGLE_APPLICATION_CREDENTIALS file, or the host's attached service account), or from a
 * service-account JSON passed in. The account needs only: create keys in Sauki's key ring,
 * read public keys, and sign (roles/cloudkms.admin on the ring is NOT needed; see
 * docs/GOOGLE-KMS.md for the narrow roles).
 */
export class GoogleKmsApi implements KmsApi {
  private readonly client: KeyManagementServiceClient;

  constructor(credentialsJson: string | null, private readonly sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))) {
    this.client = credentialsJson
      ? new KeyManagementServiceClient({ credentials: JSON.parse(credentialsJson) as Record<string, string> })
      : new KeyManagementServiceClient();
  }

  async createSigningKey(keyRing: string, keyId: string, protection: KmsProtectionLevel): Promise<string> {
    const [key] = await this.client.createCryptoKey({
      parent: keyRing,
      cryptoKeyId: keyId,
      cryptoKey: {
        purpose: "ASYMMETRIC_SIGN",
        versionTemplate: { algorithm: "EC_SIGN_ED25519", protectionLevel: protection === "hsm" ? "HSM" : "SOFTWARE" },
        labels: { app: "sauki", kind: "wallet" },
      },
    });
    if (!key.name) throw new Error("Cloud KMS did not return the new key's name");
    return `${key.name}/cryptoKeyVersions/1`;
  }

  async getPublicKeyPem(keyVersionName: string): Promise<string> {
    // A new key version can take a moment to generate (always for HSM keys).
    for (let attempt = 0; ; attempt++) {
      try {
        const [pub] = await this.client.getPublicKey({ name: keyVersionName });
        if (!pub.pem) throw new Error("Cloud KMS returned no public key");
        return pub.pem;
      } catch (err) {
        const pending = (err as { code?: number }).code === 9; // FAILED_PRECONDITION: still generating
        if (!pending || attempt >= 10) throw err;
        await this.sleep(500);
      }
    }
  }

  async sign(keyVersionName: string, data: Buffer): Promise<Buffer> {
    const [res] = await this.client.asymmetricSign({ name: keyVersionName, data });
    if (res.name !== keyVersionName || !res.signature) throw new Error("Cloud KMS returned an unexpected signing response");
    return Buffer.from(res.signature);
  }
}
