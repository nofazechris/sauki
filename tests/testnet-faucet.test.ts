import { Keypair } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { TestnetFaucet } from "@/server/demo/testnet-faucet";
import { HorizonGateway } from "@/server/stellar/gateway";
import { resolveNetworkConfig } from "@/server/stellar/network";
import { FakeStellarGateway } from "./support/fake-gateway";

describe("Testnet demo faucet", () => {
  it("refuses to exist outside Testnet", () => {
    expect(() => new TestnetFaucet(new HorizonGateway(resolveNetworkConfig("public")))).toThrow(/Testnet/);
  });

  it("sends test XLM as an ordinary on-chain payment, and rate-limits each address", async () => {
    const gateway = new FakeStellarGateway();
    const user = Keypair.random().publicKey();
    gateway.addAccount(user, "3");
    const faucet = new TestnetFaucet(gateway, { xlm: "20" });

    const r = await faucet.fund(user);
    expect(r.xlm).toBe("20");
    // The in-memory fake has no DEX, so the USDC leg is skipped rather than failing the request.
    expect(r.usdc).toBeNull();
    expect((await gateway.getAccount(user))!.balances[0]!.balance).toBe("23.0000000");
    expect(gateway.payments.at(-1)).toMatchObject({ to: user, assetCode: "XLM", amount: "20.0000000" });

    await expect(faucet.fund(user)).rejects.toThrow("cooldown");
  });
});
