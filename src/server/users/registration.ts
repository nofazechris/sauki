import { recordAuditEvent } from "@/server/audit/audit";
import type { AccessPolicy } from "@/server/beta/access";
import { isPinHash } from "@/server/auth/pin-hash";
import type { PinService } from "@/server/auth/pin-service";
import { users, type User } from "@/server/db/schema";
import type { AppDatabase } from "@/server/db/types";
import type { SupportedCountry } from "@/server/phone/countries";
import { normalizePhoneNumber } from "@/server/phone/normalize";
import type { UserRepository } from "@/server/users/user-repository";
import type { ProvisioningResult, WalletProvisioningService } from "@/server/wallets/provisioning";

export type RegistrationError =
  | "invalid_phone"
  | "unsupported_country"
  | "already_registered"
  /** Closed beta: the number is not on the invite list. */
  | "not_invited"
  | "pin_format"
  | "pin_too_weak"
  | "pin_mismatch";

export type WalletState =
  | { readonly status: "active"; readonly publicKey: string }
  /** Still being set up (slow network) or failed and queued for retry. The user can log in meanwhile. */
  | { readonly status: "pending" };

export type RegistrationResult =
  | { readonly ok: true; readonly user: User; readonly wallet: WalletState }
  | { readonly ok: false; readonly error: RegistrationError };

export interface RegistrationDeps {
  readonly db: AppDatabase;
  readonly pins: PinService;
  readonly users: UserRepository;
  readonly provisioning: Pick<WalletProvisioningService, "provisionWallet">;
  /** Closed-beta gate. Absent means open registration. */
  readonly access?: Pick<AccessPolicy, "canRegister">;
  /** How long registration waits for the wallet before answering "being set up". USSD screens can't wait long. */
  readonly walletWaitMs?: number;
  /** Runs once the wallet is ready, without delaying the answer: collects money already waiting. */
  readonly onWalletReady?: (userId: string) => Promise<unknown>;
  /** Told about wallet setup that may outlive the answer, so the host keeps running until it ends. */
  readonly keepAlive?: (work: Promise<unknown>) => void;
  readonly log?: (message: string) => void;
}

/**
 * User registration (PRD §6.2): validate number → reject duplicates → store user with an
 * Argon2id PIN hash → provision the user's own Stellar wallet.
 */
export class RegistrationService {
  constructor(private readonly deps: RegistrationDeps) {}

  /** One-shot form: validates the PIN pair, hashes, registers. */
  async registerWithPin(input: {
    phoneNumber: string;
    pin: string;
    pinConfirmation: string;
    defaultCountry?: SupportedCountry;
  }): Promise<RegistrationResult> {
    if (input.pin !== input.pinConfirmation) return { ok: false, error: "pin_mismatch" };
    const created = await this.deps.pins.createPinHash(input.pin);
    if (!created.ok) return created;
    return this.register({ phoneNumber: input.phoneNumber, pinHash: created.pinHash, defaultCountry: input.defaultCountry });
  }

  /**
   * Two-step form used by USSD: the PIN was hashed when first entered and the confirmation
   * checked against that hash, so the plaintext PIN never needs to be kept between requests.
   */
  async register(input: { phoneNumber: string; pinHash: string; defaultCountry?: SupportedCountry }): Promise<RegistrationResult> {
    if (!isPinHash(input.pinHash)) throw new Error("register() requires an Argon2id hash from PinService");

    const phone = normalizePhoneNumber(input.phoneNumber, input.defaultCountry);
    if (!phone.ok) return { ok: false, error: phone.error };
    if (await this.deps.users.findByPhone(phone.e164)) return { ok: false, error: "already_registered" };
    if (this.deps.access && !this.deps.access.canRegister(phone.e164)) return { ok: false, error: "not_invited" };

    const [user] = await this.deps.db
      .insert(users)
      .values({ phoneNumber: phone.e164, countryCode: phone.country, pinHash: input.pinHash })
      .onConflictDoNothing({ target: users.phoneNumber })
      .returning();
    if (!user) return { ok: false, error: "already_registered" }; // lost a race with a parallel registration

    await recordAuditEvent(this.deps.db, { userId: user.id, eventType: "user.registered", metadata: { country: phone.country } });
    const wallet = await this.provisionWithin(user.id);
    const fresh = (await this.deps.users.findById(user.id)) ?? user;
    return { ok: true, user: fresh, wallet };
  }

  /** Retry for users whose wallet is still pending, e.g. on their next login. */
  async ensureWallet(userId: string): Promise<WalletState> {
    return this.provisionWithin(userId);
  }

  private async provisionWithin(userId: string): Promise<WalletState> {
    const log = this.deps.log ?? ((m: string) => console.warn(m));
    const attempt = this.deps.provisioning.provisionWallet(userId).then(
      (r): WalletState => toWalletState(r),
      (err: unknown): WalletState => {
        // Network trouble: the user is registered; provisioning is retried later.
        log(`[registration] wallet provisioning error for user ${userId}: ${err instanceof Error ? err.name : "unknown"}`);
        return { status: "pending" };
      },
    );
    const all = attempt.then(async (wallet) => {
      // A failure here is retried by the background job and when the user looks at their balance.
      if (wallet.status === "active") await this.deps.onWalletReady?.(userId).catch(() => undefined);
      return wallet;
    });
    this.deps.keepAlive?.(all);
    const waitMs = this.deps.walletWaitMs ?? 20_000;
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<WalletState>((resolve) => {
      timer = setTimeout(() => resolve({ status: "pending" }), waitMs);
    });
    try {
      return await Promise.race([attempt, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }
}

function toWalletState(r: ProvisioningResult): WalletState {
  return r.status === "active" ? { status: "active", publicKey: r.wallet.stellarPublicKey } : { status: "pending" };
}
