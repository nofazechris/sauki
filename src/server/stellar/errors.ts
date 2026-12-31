/**
 * Domain-level Stellar failures. Horizon result codes are mapped to these so services and
 * USSD menus can show short, safe messages without exposing infrastructure details.
 */
export type StellarFailureCode =
  | "insufficient_balance"
  | "insufficient_reserve"
  | "destination_missing"
  | "destination_no_trustline"
  | "source_no_trustline"
  | "account_exists"
  | "bad_sequence"
  | "fee_too_low"
  | "expired"
  | "bad_auth"
  | "memo_required"
  | "network_unavailable"
  | "unknown";

export class StellarError extends Error {
  constructor(
    public readonly code: StellarFailureCode,
    message: string,
    /** Raw Horizon result codes for diagnostics (never contain secrets). */
    public readonly resultCodes?: { transaction?: string; operations?: string[] },
  ) {
    super(message);
    this.name = "StellarError";
  }
}

const OPERATION_CODES: Record<string, StellarFailureCode> = {
  op_underfunded: "insufficient_balance",
  op_low_reserve: "insufficient_reserve",
  op_no_destination: "destination_missing",
  op_no_trust: "destination_no_trustline",
  op_src_no_trust: "source_no_trustline",
  op_not_authorized: "destination_no_trustline",
  op_line_full: "destination_no_trustline",
  op_already_exists: "account_exists",
  op_bad_auth: "bad_auth",
};

const TRANSACTION_CODES: Record<string, StellarFailureCode> = {
  tx_bad_seq: "bad_sequence",
  tx_insufficient_fee: "fee_too_low",
  tx_insufficient_balance: "insufficient_reserve",
  tx_too_late: "expired",
  tx_bad_auth: "bad_auth",
  tx_bad_auth_extra: "bad_auth",
  tx_no_source_account: "destination_missing",
};

export function classifyResultCodes(codes: { transaction?: string; operations?: string[] }): StellarFailureCode {
  for (const op of codes.operations ?? []) {
    if (op !== "op_success" && OPERATION_CODES[op]) return OPERATION_CODES[op];
  }
  if (codes.transaction && TRANSACTION_CODES[codes.transaction]) return TRANSACTION_CODES[codes.transaction]!;
  return "unknown";
}
