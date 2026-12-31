import { Account, type Claimant, FeeBumpTransaction, Keypair, type Transaction } from "@stellar/stellar-sdk";
import { fromStroops, toStroops } from "@/server/balances/balance-service";
import { classifyResultCodes, StellarError } from "@/server/stellar/errors";
import type {
  AccountSnapshot,
  BalanceLine,
  IncomingPayment,
  StellarGateway,
  SubmitResult,
  TransactionLookup,
} from "@/server/stellar/gateway";
import { minimumBalanceXlm, resolveNetworkConfig, transactionHashHex } from "@/server/stellar/network";

type Mode = "apply" | "reject" | "timeout_not_applied" | "timeout_applied" | "network_down";
type Line = { code: string; issuer: string | null; stroops: bigint };
type State = Map<string, { seq: bigint; lines: Line[] }>;
/** Money waiting on the ledger until one of its claimants takes it. */
type Claimable = { code: string; issuer: string | null; stroops: bigint; claimants: Claimant[] };

/** Evaluates the time conditions Sauki uses: "before T" and "not before T". */
function mayClaim(claimant: Claimant, atUnix: number): boolean {
  const met = (p: Record<string, unknown>): boolean => {
    if ("not" in p) return !met(p.not as Record<string, unknown>);
    if ("before_absolute_time" in p) return atUnix < Number(p.before_absolute_time);
    if ("unconditional" in p) return true;
    throw new Error("fake does not support this claim condition");
  };
  return met(JSON.parse(JSON.stringify(claimant.predicate)) as Record<string, unknown>);
}

const FEE_PER_OP = 100n;

/**
 * In-memory Stellar for unit tests, following the real rules that matter here:
 * signatures for every acting account, atomic transactions, minimum reserves, trustlines
 * for non-native assets, fees, and a confirmed incoming-payments feed.
 */
export class FakeStellarGateway implements StellarGateway {
  readonly network;
  private state: State = new Map();
  readonly claimables = new Map<string, Claimable>();
  /** Ledger close time. */
  clock: () => Date = () => new Date();
  /** What users signed: for a fee-bump, the transaction inside it. */
  readonly submitted: Transaction[] = [];
  readonly payments: IncomingPayment[] = [];
  private readonly applied = new Map<string, number>();
  private ledger = 1000;
  private opCounter = 0;
  nextMode: Mode = "apply";

  constructor(usdcIssuer?: string) {
    this.network = resolveNetworkConfig("testnet", usdcIssuer ? { usdcIssuer } : {});
  }

  addAccount(publicKey: string, xlm = "10000.0000000"): void {
    this.state.set(publicKey, { seq: 1n, lines: [{ code: "XLM", issuer: null, stroops: toStroops(xlm) }] });
  }

  /** Simulates an external wallet paying `to` (recorded as a confirmed incoming payment). */
  externalPayment(from: string, to: string, assetCode: string, amount: string): void {
    const acc = this.state.get(to);
    if (!acc) throw new Error("no such account");
    const issuer = assetCode === "XLM" ? null : this.network.usdc.issuer;
    const line = acc.lines.find((l) => l.code === assetCode && l.issuer === issuer);
    if (!line) throw new Error("no trustline");
    line.stroops += toStroops(amount);
    this.record("payment", from, to, assetCode, issuer, amount, `ext${++this.opCounter}`.padEnd(64, "0"));
  }

  async loadAccount(publicKey: string) {
    const acc = this.state.get(publicKey);
    if (!acc) throw new StellarError("destination_missing", "not found");
    return new Account(publicKey, acc.seq.toString());
  }

  async getAccount(publicKey: string): Promise<AccountSnapshot | null> {
    if (this.nextMode === "network_down") throw new StellarError("network_unavailable", "down");
    const acc = this.state.get(publicKey);
    if (!acc) return null;
    return {
      accountId: publicKey,
      subentryCount: acc.lines.length - 1,
      balances: acc.lines.map(
        (l): BalanceLine => ({ assetCode: l.code, assetIssuer: l.issuer, balance: fromStroops(l.stroops), sellingLiabilities: "0.0000000" }),
      ),
    };
  }

  async submitTransaction(submitted: Transaction | FeeBumpTransaction): Promise<SubmitResult> {
    const bump = submitted instanceof FeeBumpTransaction ? submitted : null;
    const tx = bump ? bump.innerTransaction : (submitted as Transaction);
    this.submitted.push(tx);
    const hash = transactionHashHex(submitted);
    const mode = this.nextMode;
    this.nextMode = "apply";
    if (mode === "reject") {
      const codes = { transaction: "tx_failed", operations: ["op_low_reserve"] };
      return { status: "failed", hash, error: new StellarError(classifyResultCodes(codes), "rejected", codes) };
    }
    if (mode === "timeout_not_applied" || mode === "network_down") return { status: "pending", hash };
    const error = this.apply(tx, hash, bump);
    if (error) return { status: "failed", hash, error };
    this.applied.set(hash, ++this.ledger);
    if (mode === "timeout_applied") return { status: "pending", hash };
    return { status: "successful", hash, ledger: this.ledger };
  }

  async getTransaction(hash: string): Promise<TransactionLookup> {
    const ledger = this.applied.get(hash);
    return ledger ? { status: "successful", hash, ledger } : { status: "not_found", hash };
  }

  async listIncomingPayments(publicKey: string, cursor: string | null, limit: number): Promise<IncomingPayment[]> {
    const after = cursor ? BigInt(cursor) : -1n;
    return this.payments.filter((p) => p.to === publicKey && BigInt(p.pagingToken) > after).slice(0, limit);
  }

  async fundWithFriendbot(publicKey: string): Promise<void> {
    this.addAccount(publicKey);
  }

  private record(kind: IncomingPayment["kind"], from: string, to: string, code: string, issuer: string | null, amount: string, hash: string) {
    const n = ++this.opCounter;
    this.payments.push({
      operationId: `op-${n}`,
      pagingToken: String(n),
      kind,
      from,
      to,
      assetCode: code,
      assetIssuer: issuer,
      amount,
      transactionHash: hash,
      createdAt: new Date(),
    });
  }

  /** Applies all operations to a copy; commits only if every one succeeds (Stellar is atomic). */
  private apply(tx: Transaction, hash: string, bump: FeeBumpTransaction | null): StellarError | null {
    if (bump) {
      const payer = Keypair.fromPublicKey(bump.feeSource);
      if (!bump.signatures.some((s) => payer.verify(Buffer.from(bump.hash()), Buffer.from(s.signature.value)))) {
        return new StellarError("bad_auth", "missing fee payer signature", { transaction: "tx_bad_auth" });
      }
    }
    const msgHash = Buffer.from(tx.hash());
    const actors = new Set([tx.source, ...tx.operations.map((op) => op.source ?? tx.source)]);
    for (const key of actors) {
      const kp = Keypair.fromPublicKey(key);
      if (!tx.signatures.some((s) => kp.verify(msgHash, Buffer.from(s.signature.value)))) {
        return new StellarError("bad_auth", `missing signature for ${key}`, { transaction: "tx_bad_auth" });
      }
    }
    const draft: State = new Map([...this.state].map(([k, v]) => [k, { seq: v.seq, lines: v.lines.map((l) => ({ ...l })) }]));
    const fail = (op: string) => new StellarError(classifyResultCodes({ operations: [op] }), op, { transaction: "tx_failed", operations: [op] });
    const native = (acc: { lines: Line[] }) => acc.lines.find((l) => l.issuer === null)!;
    const reserve = (acc: { lines: Line[] }) => toStroops(minimumBalanceXlm(acc.lines.length - 1).toFixed(7));
    const pending: Parameters<FakeStellarGateway["record"]>[] = [];
    const created = new Map<string, Claimable>();
    const claimed = new Set<string>();
    let sponsoring: string | null = null;

    const src = draft.get(tx.source);
    if (!src) return new StellarError("destination_missing", "no source", { transaction: "tx_no_source_account" });
    if (BigInt(tx.sequence) !== src.seq + 1n) {
      const codes = { transaction: "tx_bad_seq" };
      return new StellarError(classifyResultCodes(codes), "bad sequence", codes);
    }
    // A fee-bump counts as one more operation, and its fee source pays for all of them.
    const fee = FEE_PER_OP * BigInt(tx.operations.length + (bump ? 1 : 0));
    const payer = bump ? draft.get(bump.feeSource) : src;
    if (!payer || native(payer).stroops - fee < 0n) {
      return new StellarError(bump ? "network_unavailable" : "insufficient_reserve", "fee", { transaction: "tx_insufficient_balance" });
    }
    native(payer).stroops -= fee;

    for (const [index, op] of tx.operations.entries()) {
      const actor = draft.get(op.source ?? tx.source);
      if (!actor) return fail("op_no_source_account");
      if (op.type === "createAccount") {
        if (draft.has(op.destination)) return fail("op_already_exists");
        const amt = toStroops(op.startingBalance);
        if (native(actor).stroops - amt < reserve(actor)) return fail("op_underfunded");
        native(actor).stroops -= amt;
        draft.set(op.destination, { seq: 1n, lines: [{ code: "XLM", issuer: null, stroops: amt }] });
        pending.push(["create_account", op.source ?? tx.source, op.destination, "XLM", null, op.startingBalance, hash]);
      } else if (op.type === "changeTrust") {
        const line = op.line as { code: string; issuer: string };
        if (!actor.lines.some((l) => l.code === line.code && l.issuer === line.issuer)) {
          actor.lines.push({ code: line.code, issuer: line.issuer, stroops: 0n });
          if (native(actor).stroops < reserve(actor)) return fail("op_low_reserve");
        }
      } else if (op.type === "payment") {
        const asset = op.asset as { code: string; issuer?: string; isNative(): boolean };
        const code = asset.isNative() ? "XLM" : asset.code;
        const issuer = asset.isNative() ? null : (asset.issuer ?? null);
        const dest = draft.get(op.destination);
        if (!dest) return fail("op_no_destination");
        const from = actor.lines.find((l) => l.code === code && l.issuer === issuer);
        if (!from) return fail("op_src_no_trust");
        const to = dest.lines.find((l) => l.code === code && l.issuer === issuer);
        if (!to) return fail("op_no_trust");
        const amt = toStroops(op.amount);
        const floor = issuer === null ? reserve(actor) : 0n;
        if (from.stroops - amt < floor) return fail("op_underfunded");
        from.stroops -= amt;
        to.stroops += amt;
        pending.push(["payment", op.source ?? tx.source, op.destination, code, issuer, op.amount, hash]);
      } else if (op.type === "beginSponsoringFutureReserves") {
        sponsoring = op.sponsoredId;
      } else if (op.type === "endSponsoringFutureReserves") {
        if (sponsoring !== (op.source ?? tx.source)) return fail("op_not_sponsored");
        sponsoring = null;
      } else if (op.type === "createClaimableBalance") {
        const asset = op.asset as { code: string; issuer?: string; isNative(): boolean };
        const code = asset.isNative() ? "XLM" : asset.code;
        const issuer = asset.isNative() ? null : (asset.issuer ?? null);
        const from = actor.lines.find((l) => l.code === code && l.issuer === issuer);
        const amt = toStroops(op.amount);
        if (sponsoring !== (op.source ?? tx.source)) return fail("op_low_reserve"); // the sender would have to lock 1 XLM
        if (!from || from.stroops - amt < (issuer === null ? reserve(actor) : 0n)) return fail("op_underfunded");
        from.stroops -= amt;
        created.set(tx.getClaimableBalanceId(index), { code, issuer, stroops: amt, claimants: op.claimants });
      } else if (op.type === "claimClaimableBalance") {
        const c = this.claimables.get(op.balanceId);
        if (!c || claimed.has(op.balanceId)) return fail("op_does_not_exist");
        const claimant = c.claimants.find((x) => x.destination === (op.source ?? tx.source));
        if (!claimant || !mayClaim(claimant, this.clock().getTime() / 1000)) return fail("op_cannot_claim");
        const line = actor.lines.find((l) => l.code === c.code && l.issuer === c.issuer);
        if (!line) return fail("op_no_trust");
        line.stroops += c.stroops;
        claimed.add(op.balanceId);
      } else {
        return new StellarError("unknown", `fake does not support ${op.type}`);
      }
    }
    if (sponsoring) return new StellarError("unknown", "sponsorship left open", { transaction: "tx_bad_sponsorship" });
    for (const [id, c] of created) this.claimables.set(id, c);
    for (const id of claimed) this.claimables.delete(id);
    src.seq += 1n;
    this.state = draft;
    for (const p of pending) this.record(...p);
    return null;
  }
}
