import { Asset, Keypair, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import type { StellarGateway } from "@/server/stellar/gateway";
import { MAX_FEE_PER_OPERATION, toStellarAsset } from "@/server/stellar/network";

/**
 * TESTNET-ONLY DEMO HELPER. Plays the part of "an external wallet" that sends test funds to a
 * user's address, so a demo doesn't depend on outside faucets.
 *
 * It uses a throwaway account created with Friendbot; its key lives only in this process's
 * memory and is never a user's key, so it sits outside the wallet signing abstraction on
 * purpose. USDC is bought on the Testnet DEX with a path payment (XLM -> Circle test USDC);
 * if Testnet has no liquidity at that moment, only XLM is sent.
 * Everything it sends arrives as a normal on-chain deposit.
 */
export class TestnetFaucet {
  private readonly key = Keypair.random();
  private ready: Promise<void> | null = null;
  private readonly lastFunded = new Map<string, number>();

  constructor(
    private readonly gateway: StellarGateway,
    private readonly opts: { xlm?: string; usdcSpendXlm?: string; cooldownMs?: number } = {},
  ) {
    if (gateway.network.network !== "testnet") throw new Error("TestnetFaucet refuses to run outside Stellar Testnet");
  }

  /** Sends test XLM, then tries to deliver test USDC. Throws "cooldown" if called too often for one address. */
  async fund(destination: string): Promise<{ xlm: string; usdc: string | null; hashes: string[] }> {
    const now = Date.now();
    const last = this.lastFunded.get(destination) ?? 0;
    if (now - last < (this.opts.cooldownMs ?? 60_000)) throw new Error("cooldown");
    this.lastFunded.set(destination, now);

    this.ready ??= this.gateway.fundWithFriendbot(this.key.publicKey()).catch((err) => {
      this.ready = null;
      throw err;
    });
    await this.ready;

    const xlm = this.opts.xlm ?? "20";
    const hashes: string[] = [];
    const sent = await this.submit(Operation.payment({ destination, asset: Asset.native(), amount: xlm }));
    if (!sent) {
      this.lastFunded.delete(destination);
      throw new Error("payment_failed");
    }
    hashes.push(sent);

    // Buy a little Circle test USDC on the Testnet DEX and deliver it in the same operation.
    let usdc: string | null = null;
    const before = await this.usdcBalance(destination);
    const bought = await this.submit(
      Operation.pathPaymentStrictSend({
        sendAsset: Asset.native(),
        sendAmount: this.opts.usdcSpendXlm ?? "25",
        destination,
        destAsset: toStellarAsset("USDC", this.gateway.network),
        destMin: "1",
        path: [],
      }),
    );
    if (bought) {
      hashes.push(bought);
      const after = await this.usdcBalance(destination);
      if (after !== null && before !== null) usdc = (Number(after) - Number(before)).toFixed(2);
    }
    return { xlm, usdc, hashes };
  }

  private async usdcBalance(publicKey: string): Promise<string | null> {
    const acc = await this.gateway.getAccount(publicKey).catch(() => null);
    const { code, issuer } = this.gateway.network.usdc;
    return acc?.balances.find((b) => b.assetCode === code && b.assetIssuer === issuer)?.balance ?? null;
  }

  private async submit(op: Parameters<TransactionBuilder["addOperation"]>[0]): Promise<string | null> {
    const source = await this.gateway.loadAccount(this.key.publicKey());
    const tx = new TransactionBuilder(source, { fee: MAX_FEE_PER_OPERATION.toString(), networkPassphrase: this.gateway.network.networkPassphrase })
      .addOperation(op)
      .setTimeout(60)
      .build();
    tx.sign(this.key);
    const result = await this.gateway.submitTransaction(tx);
    if (result.status === "successful") return result.hash;
    if (result.status === "pending") {
      const lookup = await this.gateway.getTransaction(result.hash).catch(() => null);
      return lookup?.status === "successful" ? result.hash : null;
    }
    return null;
  }
}
