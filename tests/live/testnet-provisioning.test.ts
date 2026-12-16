import { randomBytes } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AppDatabase } from "@/server/db/types";
import { DevTestnetSigner } from "@/server/signing/dev-signer";
import { EnvPlatformSigner } from "@/server/signing/platform";
import { HorizonGateway } from "@/server/stellar/gateway";
import { resolveNetworkConfig } from "@/server/stellar/network";
import { WalletProvisioningService } from "@/server/wallets/provisioning";
import { createTestDb, insertUser } from "../support/db";

/**
 * Real Stellar Testnet. Opt-in because it needs network access and Friendbot:
 *   npm run test:testnet
 * Uses a throwaway funding account and an in-process database; no .env needed.
 */
describe.skipIf(!process.env.RUN_TESTNET_TESTS)("live Testnet wallet provisioning", () => {
  const gateway = new HorizonGateway(resolveNetworkConfig("testnet"));
  const platform = Keypair.random();
  let db: AppDatabase;
  let close: () => Promise<void>;

  beforeAll(async () => {
    ({ db, close } = await createTestDb());
    await gateway.fundWithFriendbot(platform.publicKey());
  }, 60_000);
  afterAll(() => close?.());

  it("creates two independent accounts, each with a USDC trustline", async () => {
    const service = new WalletProvisioningService({
      db,
      gateway,
      walletSigner: new DevTestnetSigner(db, randomBytes(32), "testnet"),
      platformSigner: new EnvPlatformSigner(platform.secret()),
      startingBalanceXlm: "3",
    });

    const results = [];
    for (const phone of ["+2348011111111", "+2348121239876"]) {
      const user = await insertUser(db, phone);
      const r = await service.provisionWallet(user.id);
      expect(r.status).toBe("active");
      results.push(r);
    }

    for (const r of results) {
      const acc = await gateway.getAccount(r.wallet.stellarPublicKey);
      expect(acc).not.toBeNull();
      expect(acc!.balances).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ assetCode: "XLM", balance: "3.0000000" }),
          expect.objectContaining({ assetCode: "USDC", assetIssuer: gateway.network.usdc.issuer }),
        ]),
      );
      if (r.status === "active" && r.transactionHash) {
        const tx = await gateway.getTransaction(r.transactionHash);
        expect(tx.status).toBe("successful");
        console.log(`provisioned ${r.wallet.stellarPublicKey}\n  https://stellar.expert/explorer/testnet/tx/${r.transactionHash}`);
      }
    }
    expect(results[0]!.wallet.stellarPublicKey).not.toBe(results[1]!.wallet.stellarPublicKey);
  }, 120_000);
});
