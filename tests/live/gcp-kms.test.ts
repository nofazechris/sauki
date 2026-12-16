import { Account, Asset, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { stellarAddressFromPem } from "@/server/signing/gcp-kms";
import { GoogleKmsApi } from "@/server/signing/gcp-kms-client";

/**
 * Opt-in check against the REAL Cloud KMS: `RUN_GCP_KMS_TESTS=1 GCP_KMS_KEY_RING=… npm run test:kms`.
 * Creates ONE new key in the ring each run (Cloud KMS keys cannot be deleted, only their
 * versions destroyed; a software key costs about $0.06 a month while enabled).
 * Moves no money and talks to no Stellar network.
 */
describe.skipIf(!process.env.RUN_GCP_KMS_TESTS)("live Google Cloud KMS", () => {
  it("creates an Ed25519 key and signs a Stellar transaction hash that verifies", async () => {
    const ring = process.env.GCP_KMS_KEY_RING;
    if (!ring) throw new Error("Set GCP_KMS_KEY_RING");
    const b64 = process.env.GCP_CREDENTIALS_JSON_BASE64;
    const kms = new GoogleKmsApi(b64 ? Buffer.from(b64, "base64").toString("utf8") : null);

    const version = await kms.createSigningKey(ring, `sauki-livetest-${Date.now()}`, "software");
    const address = stellarAddressFromPem(await kms.getPublicKeyPem(version));
    expect(address).toMatch(/^G[A-Z2-7]{55}$/);

    const tx = new TransactionBuilder(new Account(address, "1"), { fee: "100", networkPassphrase: Networks.TESTNET })
      .addOperation(Operation.payment({ destination: Keypair.random().publicKey(), asset: Asset.native(), amount: "1" }))
      .setTimeout(60)
      .build();
    const hash = Buffer.from(tx.hash());
    const signature = await kms.sign(version, hash);
    expect(signature).toHaveLength(64);
    expect(Keypair.fromPublicKey(address).verify(hash, signature)).toBe(true);
  }, 60_000);
});
