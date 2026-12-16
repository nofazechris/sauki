/**
 * Closed-beta access (registration gate). In "invite_only" mode only numbers on the invite
 * list can create an account; existing accounts are unaffected (suspend an account to remove
 * someone). Testnet defaults to "open", mainnet to "invite_only".
 */
export type RegistrationAccess = "open" | "invite_only";

export interface AccessConfig {
  readonly mode: RegistrationAccess;
  /** E.164 numbers, already normalised by config parsing. */
  readonly invitedNumbers: readonly string[];
}

export class AccessPolicy {
  private readonly invited: ReadonlySet<string>;

  constructor(private readonly config: AccessConfig) {
    this.invited = new Set(config.invitedNumbers);
  }

  get inviteOnly(): boolean {
    return this.config.mode === "invite_only";
  }

  canRegister(e164: string): boolean {
    return !this.inviteOnly || this.invited.has(e164);
  }
}
