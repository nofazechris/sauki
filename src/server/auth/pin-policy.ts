export interface PinPolicy {
  readonly minLength: number;
  readonly maxLength: number;
}

export type PinPolicyError = "pin_format" | "pin_too_weak";

/**
 * Configurable 4–6 digit PIN (PRD §13.1). Rejects the PINs attackers try first:
 * one repeated digit (0000) and straight runs (1234, 9876).
 */
export function checkPinPolicy(pin: string, policy: PinPolicy): { ok: true } | { ok: false; error: PinPolicyError } {
  if (!/^\d+$/.test(pin) || pin.length < policy.minLength || pin.length > policy.maxLength) {
    return { ok: false, error: "pin_format" };
  }
  if (/^(\d)\1+$/.test(pin)) return { ok: false, error: "pin_too_weak" };
  const digits = [...pin].map(Number);
  const steps = digits.slice(1).map((d, i) => d - digits[i]!);
  if (steps.every((s) => s === 1) || steps.every((s) => s === -1)) return { ok: false, error: "pin_too_weak" };
  return { ok: true };
}
