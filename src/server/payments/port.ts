import type { PinVerification } from "@/server/auth/auth-service";
import type { SupportedAssetCode } from "@/server/stellar/network";

export type PaymentRecipient =
  | { readonly kind: "phone"; readonly userId: string }
  | { readonly kind: "address"; readonly address: string };

export interface PaymentRequest {
  readonly senderUserId: string;
  readonly recipient: PaymentRecipient;
  readonly asset: SupportedAssetCode;
  /** Decimal string, at most 7 places. */
  readonly amount: string;
  /** One per confirmed summary screen, so a retried request never pays twice. */
  readonly idempotencyKey: string;
  /** Fresh, single-use proof that the sender just entered their PIN. */
  readonly pinVerification: PinVerification;
}

export type PaymentFailure =
  | "insufficient_balance"
  | "insufficient_xlm_reserve"
  | "recipient_no_trustline"
  | "recipient_not_found"
  | "sender_wallet_not_ready"
  | "network_unavailable"
  /** Submitted but never included before its time bound: it can no longer be applied. */
  | "expired"
  /** Above the closed-beta per-payment or 24-hour limit. */
  | "limit_exceeded"
  | "rejected";

export type PaymentOutcome =
  | { readonly status: "successful"; readonly transactionHash: string }
  /** Submitted but not yet confirmed. Never shown as success (PRD §12). */
  | { readonly status: "pending"; readonly transactionHash: string }
  | { readonly status: "failed"; readonly reason: PaymentFailure }
  | { readonly status: "duplicate"; readonly transactionHash: string | null }
  /** This build has no payment executor wired in. Nothing was signed or submitted. */
  | { readonly status: "unavailable" };

/** What the USSD menus need from the payment system. Implemented in Stage 4. */
export interface PaymentsPort {
  send(request: PaymentRequest): Promise<PaymentOutcome>;
}

/**
 * PLACEHOLDER until Stage 4: refuses every payment. It never signs or submits anything,
 * and the menus tell the user plainly that no money moved.
 */
export class PaymentsNotEnabled implements PaymentsPort {
  async send(): Promise<PaymentOutcome> {
    return { status: "unavailable" };
  }
}
