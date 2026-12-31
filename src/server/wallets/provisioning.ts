import { Operation, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { and, eq } from "drizzle-orm";
import { recordAuditEvent } from "@/server/audit/audit";
import { reservedWallets, users, wallets, type Wallet } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";
import { issueSigningAuthorization } from "@/server/signing/authorization";
import type { PlatformSigner, WalletSigner } from "@/server/signing/types";
import { StellarError } from "@/server/stellar/errors";
import { confirmTransaction, type AccountSnapshot, type StellarGateway, type SubmitResult } from "@/server/stellar/gateway";
import { MAX_FEE_PER_OPERATION, toStellarAsset, transactionHashHex } from "@/server/stellar/network";

export interface ProvisioningDeps {
  readonly db: AppDatabase;
  readonly gateway: StellarGateway;
  readonly walletSigner: WalletSigner;
  readonly platformSigner: PlatformSigner;
  readonly startingBalanceXlm: string;
  /** Seconds a provisioning transaction stays valid. */
  readonly txTimeoutSeconds?: number;
  readonly confirm?: typeof confirmTransaction;
  /** Wait between retries after a sequence-number collision. */
  readonly sleep?: (ms: number) => Promise<void>;
  /** How often to check whether a waiting sign-up lost its sequence number to another one. */
  readonly overtakenCheckMs?: number;
}

export type ProvisioningResult =
  | { readonly status: "active"; readonly wallet: Wallet; readonly transactionHash: string | null }
  | { readonly status: "pending"; readonly wallet: Wallet; readonly transactionHash: string }
  | { readonly status: "failed"; readonly wallet: Wallet; readonly reason: string };

const MAX_SEQUENCE_RETRIES = 8;
const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function isSequenceCollision(r: SubmitResult): boolean {
  return r.status === "failed" && r.error.resultCodes?.transaction === "tx_bad_seq";
}

/**
 * Gives a user their own Stellar account (PRD §8.1–8.2):
 *   1. A new key is generated inside the signer; only the public key comes back.
 *   2. ONE transaction, fee paid by the platform funding account:
 *        createAccount(user, startingBalance)  — platform as source
 *        changeTrust(USDC code+issuer)        — user account as source
 *      so the account never exists without its USDC trustline.
 *   3. Status becomes `active` only after Horizon confirms the transaction.
 *
 * Safe to call repeatedly: it reconciles against on-chain state first, so a retry after a
 * timeout never creates a second account or a duplicate trustline.
 */
export class WalletProvisioningService {
  constructor(private readonly deps: ProvisioningDeps) {}

  async provisionWallet(userId: string): Promise<ProvisioningResult> {
    const { db, gateway } = this.deps;
    const wallet = await this.getOrCreateWalletRecord(userId);
    if (wallet.provisioningStatus === "active") {
      return { status: "active", wallet, transactionHash: null };
    }

    const onChain = await gateway.getAccount(wallet.stellarPublicKey);
    if (onChain && hasUsdcTrustline(onChain, gateway)) {
      return { status: "active", wallet: await this.markActive(wallet), transactionHash: null };
    }

    let { tx, submitted } = await this.submitProvisioning(wallet, userId, onChain === null);
    // Every sign-up uses the platform account's sequence number, so simultaneous sign-ups can
    // collide. tx_bad_seq means the transaction was not applied: rebuild it and try again.
    for (let retry = 0; retry < MAX_SEQUENCE_RETRIES && isSequenceCollision(submitted); retry++) {
      await (this.deps.sleep ?? defaultSleep)(300 + Math.random() * 1200);
      ({ tx, submitted } = await this.submitProvisioning(wallet, userId, onChain === null));
    }
    if (submitted.status === "successful") {
      return { status: "active", wallet: await this.markActive(wallet, submitted.hash), transactionHash: submitted.hash };
    }
    if (submitted.status === "failed") {
      // A concurrent attempt may have provisioned it first (op_already_exists / tx_bad_seq).
      const recheck = await gateway.getAccount(wallet.stellarPublicKey).catch(() => null);
      if (recheck && hasUsdcTrustline(recheck, gateway)) {
        return { status: "active", wallet: await this.markActive(wallet), transactionHash: null };
      }
      return this.markFailed(wallet, submitted.error);
    }

    // Outcome unknown (timeout / Horizon error): confirm by hash until the time bound passes.
    const confirm = this.deps.confirm ?? confirmTransaction;
    const lookup = await confirm(gateway, submitted.hash, { maxTimeUnix: Number(tx.timeBounds?.maxTime ?? 0) });
    if (lookup.status === "successful") {
      return { status: "active", wallet: await this.markActive(wallet, lookup.hash), transactionHash: lookup.hash };
    }
    if (lookup.status === "failed") {
      return this.markFailed(wallet, new StellarError("unknown", "Provisioning transaction failed on-chain"));
    }
    // Still not found after the time bound: it can no longer be applied, but we only know
    // that if Horizon was reachable. Leave it pending; the next call reconciles on-chain state.
    const [updated] = await db
      .update(wallets)
      .set({ lastError: "submission_unconfirmed" })
      .where(eq(wallets.id, wallet.id))
      .returning();
    await recordAuditEvent(db, {
      userId,
      eventType: "wallet.provisioning_unconfirmed",
      metadata: { publicKey: wallet.stellarPublicKey, transactionHash: submitted.hash },
    });
    return { status: "pending", wallet: updated ?? wallet, transactionHash: submitted.hash };
  }

  /**
   * Adds the USDC trustline to an existing account that lacks it (e.g. created before USDC
   * was configured, or removed by an operator). The platform pays the fee; the user's key
   * signs only a changeTrust (signer policy "trustline"). Returns true when the trustline exists.
   */
  async ensureUsdcTrustline(userId: string): Promise<boolean> {
    const { db, gateway } = this.deps;
    const [wallet] = await db.select().from(wallets).where(eq(wallets.userId, userId)).limit(1);
    if (!wallet) return false;
    const onChain = await gateway.getAccount(wallet.stellarPublicKey);
    if (!onChain) return false;
    if (hasUsdcTrustline(onChain, gateway)) return true;

    const tx = await this.buildProvisioningTx(wallet.stellarPublicKey, false);
    await this.deps.platformSigner.sign(tx);
    await this.deps.walletSigner.sign(
      tx,
      issueSigningAuthorization({ purpose: "trustline", publicKey: wallet.stellarPublicKey, userId, transaction: tx }),
    );
    const result = await gateway.submitTransaction(tx);
    if (result.status !== "successful") return false;
    await recordAuditEvent(db, {
      userId,
      eventType: "wallet.trustline_added",
      metadata: { publicKey: wallet.stellarPublicKey, transactionHash: result.hash },
    });
    return true;
  }

  private async getOrCreateWalletRecord(userId: string): Promise<Wallet> {
    const { db, gateway, walletSigner } = this.deps;
    const existing = await db.select().from(wallets).where(eq(wallets.userId, userId)).limit(1);
    if (existing[0]) return existing[0];

    // Someone may already have sent this number money: then its address was set aside.
    const [reserved] = await db
      .select({ publicKey: reservedWallets.stellarPublicKey })
      .from(users)
      .innerJoin(reservedWallets, eq(reservedWallets.phoneNumber, users.phoneNumber))
      .where(eq(users.id, userId))
      .limit(1);
    const publicKey = reserved?.publicKey ?? (await walletSigner.createKey());
    const inserted = await db
      .insert(wallets)
      .values({ userId, stellarPublicKey: publicKey, network: gateway.network.network, provisioningStatus: "pending" })
      .onConflictDoNothing({ target: wallets.userId })
      .returning();
    if (inserted[0]) {
      await recordAuditEvent(db, { userId, eventType: "wallet.provisioning_started", metadata: { publicKey } });
      return inserted[0];
    }
    // Lost a race with a concurrent request for the same user: use the winner's wallet.
    // The orphaned key never received funds and is harmless.
    const [winner] = await db.select().from(wallets).where(eq(wallets.userId, userId)).limit(1);
    if (!winner) throw new Error("Wallet record vanished during provisioning");
    return winner;
  }

  private async submitProvisioning(wallet: Wallet, userId: string, createAccount: boolean) {
    const tx = await this.buildProvisioningTx(wallet.stellarPublicKey, createAccount);
    await this.deps.platformSigner.sign(tx);
    await this.deps.walletSigner.sign(
      tx,
      issueSigningAuthorization({ purpose: "provisioning", publicKey: wallet.stellarPublicKey, userId, transaction: tx }),
    );
    return { tx, submitted: await this.submitUnlessOvertaken(tx) };
  }

  /**
   * Submits a platform transaction without waiting on one that can no longer succeed. When two
   * sign-ups use the same sequence number, Horizon doesn't reject the loser: it holds the request
   * for about 30 seconds and answers 504. So while waiting, watch the platform account. Once its
   * sequence number has passed ours and our transaction isn't on the ledger, report a collision.
   * If a lagging Horizon server ever made this wrong, the retry is still safe: creating the same
   * account twice fails, and provisionWallet then finds the existing one.
   */
  private async submitUnlessOvertaken(tx: Transaction): Promise<SubmitResult> {
    const { gateway, platformSigner } = this.deps;
    const interval = this.deps.overtakenCheckMs ?? 1500;
    const hash = transactionHashHex(tx);
    let answered = false;
    const submission = gateway.submitTransaction(tx).finally(() => {
      answered = true;
    });
    const watch = async (): Promise<SubmitResult> => {
      let missing = 0;
      while (!answered) {
        await defaultSleep(interval);
        if (answered) break;
        try {
          const account = await gateway.loadAccount(platformSigner.publicKey);
          if (BigInt(account.sequenceNumber()) < BigInt(tx.sequence)) continue;
          const found = await gateway.getTransaction(hash);
          if (found.status === "successful") return { status: "successful", hash, ledger: found.ledger };
          if (found.status === "failed") {
            return { status: "failed", hash, error: new StellarError("unknown", "Provisioning transaction failed on-chain") };
          }
          if (++missing < 2) continue; // look twice, in case one Horizon server is behind
          const codes = { transaction: "tx_bad_seq" };
          return { status: "failed", hash, error: new StellarError("bad_sequence", "Another sign-up used this sequence number", codes) };
        } catch {
          // Horizon is unreachable right now: keep waiting for the submission itself.
        }
      }
      return submission;
    };
    return Promise.race([submission, watch()]);
  }

  private async buildProvisioningTx(userPublicKey: string, createAccount: boolean): Promise<Transaction> {
    const { gateway, platformSigner, startingBalanceXlm } = this.deps;
    const platformAccount = await gateway.loadAccount(platformSigner.publicKey);
    const builder = new TransactionBuilder(platformAccount, {
      fee: MAX_FEE_PER_OPERATION.toString(),
      networkPassphrase: gateway.network.networkPassphrase,
    });
    if (createAccount) {
      builder.addOperation(Operation.createAccount({ destination: userPublicKey, startingBalance: startingBalanceXlm }));
    }
    builder.addOperation(Operation.changeTrust({ asset: toStellarAsset("USDC", gateway.network), source: userPublicKey }));
    return builder.setTimeout(this.deps.txTimeoutSeconds ?? 60).build();
  }

  private async markActive(wallet: Wallet, transactionHash?: string): Promise<Wallet> {
    const { db } = this.deps;
    const updated = await db.transaction(async (trx) => {
      const [w] = await trx
        .update(wallets)
        .set({ provisioningStatus: "active", lastError: null })
        .where(eq(wallets.id, wallet.id))
        .returning();
      await trx
        .update(users)
        .set({ stellarPublicKey: wallet.stellarPublicKey })
        .where(eq(users.id, wallet.userId));
      await trx
        .update(users)
        .set({ accountStatus: "active" })
        .where(and(eq(users.id, wallet.userId), eq(users.accountStatus, "pending_wallet")));
      return w;
    });
    await recordAuditEvent(db, {
      userId: wallet.userId,
      eventType: "wallet.provisioned",
      metadata: { publicKey: wallet.stellarPublicKey, transactionHash: transactionHash ?? null },
    });
    return updated ?? wallet;
  }

  private async markFailed(wallet: Wallet, error: StellarError): Promise<ProvisioningResult> {
    const { db } = this.deps;
    const [updated] = await db
      .update(wallets)
      .set({ provisioningStatus: "failed", lastError: error.code })
      .where(eq(wallets.id, wallet.id))
      .returning();
    await recordAuditEvent(db, {
      userId: wallet.userId,
      eventType: "wallet.provisioning_failed",
      metadata: { publicKey: wallet.stellarPublicKey, code: error.code, resultCodes: error.resultCodes ?? null },
    });
    return { status: "failed", wallet: updated ?? wallet, reason: error.code };
  }
}

export function hasUsdcTrustline(account: AccountSnapshot, gateway: Pick<StellarGateway, "network">): boolean {
  const { code, issuer } = gateway.network.usdc;
  return account.balances.some((b) => b.assetCode === code && b.assetIssuer === issuer);
}
