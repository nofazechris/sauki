import { hash, verify, type Algorithm, type Options } from "@node-rs/argon2";

/**
 * Argon2id with OWASP-recommended parameters (19 MiB memory, 2 iterations, 1 lane).
 * Each hash embeds its own random salt and parameters.
 */
const ARGON2ID = 2 as Algorithm; // `Algorithm.Argon2id` is a const enum, unusable under isolatedModules.
const OPTIONS: Options = { algorithm: ARGON2ID, memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export async function hashPin(pin: string): Promise<string> {
  return hash(pin, OPTIONS);
}

export function isPinHash(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("$argon2id$");
}

export async function verifyPinHash(pinHash: string, pin: string): Promise<boolean> {
  if (!isPinHash(pinHash)) return false;
  try {
    return await verify(pinHash, pin);
  } catch {
    return false;
  }
}

/** A real hash of a random value, verified against when the user does not exist so timing does not reveal it. */
let decoy: Promise<string> | null = null;
export function decoyHash(): Promise<string> {
  decoy ??= hashPin(crypto.randomUUID());
  return decoy;
}
