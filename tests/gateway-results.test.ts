import { Account, AccountRequiresMemoError, Asset, BadResponseError, Horizon, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EnvPlatformSigner } from "@/server/signing/platform";
import { HorizonGateway } from "@/server/stellar/gateway";
import { resolveNetworkConfig } from "@/server/stellar/network";
import { sponsorFee } from "@/server/stellar/sponsored-fee";

/** How the real gateway reads Horizon's answers to a payment whose fee Sauki pays. */
describe("HorizonGateway results for sponsored payments", () => {
  const gateway = new HorizonGateway(resolveNetworkConfig("testnet", {}));
  afterEach(() => vi.restoreAllMocks());

  async function submitWith(error: Error) {
    const user = Keypair.random();
    const inner = new TransactionBuilder(new Account(user.publicKey(), "1"), { fee: "100", networkPassphrase: Networks.TESTNET })
      .addOperation(Operation.payment({ destination: Keypair.random().publicKey(), asset: Asset.native(), amount: "1" }))
      .setTimeout(60)
      .build();
    inner.sign(user);
    vi.spyOn(Horizon.Server.prototype, "submitTransaction").mockRejectedValue(error);
    return gateway.submitTransaction(await sponsorFee(new EnvPlatformSigner(Keypair.random().secret()), inner));
  }
  const refused = (result_codes: object) =>
    new BadResponseError("refused", { status: 400, data: { extras: { result_codes } } } as unknown as ConstructorParameters<typeof BadResponseError>[1]);

  it("reports why the user's own transaction failed, not that the wrapper did", async () => {
    const r = await submitWith(
      refused({ transaction: "tx_fee_bump_inner_failed", inner_transaction: "tx_failed", operations: ["op_underfunded"] }),
    );
    expect(r).toMatchObject({ status: "failed", error: { code: "insufficient_balance" } });
  });

  it("blames the service when the funding account cannot pay the fee", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await submitWith(refused({ transaction: "tx_insufficient_balance" }));
    expect(r).toMatchObject({ status: "failed", error: { code: "network_unavailable" } });
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("top it up"));
  });

  it("refuses an address that needs a memo, before anything is sent", async () => {
    const r = await submitWith(new AccountRequiresMemoError("memo", Keypair.random().publicKey(), 0));
    expect(r).toMatchObject({ status: "failed", error: { code: "memo_required" } });
  });
});
