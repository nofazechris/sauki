import type { AuthService } from "@/server/auth/auth-service";
import type { PinService } from "@/server/auth/pin-service";
import type { SessionData, SessionService } from "@/server/auth/sessions";
import type { BalanceReader } from "@/server/balances/balance-service";
import type { UssdSession } from "@/server/db/schema";
import type { HistoryReader } from "@/server/history/history-service";
import type { PaymentsPort } from "@/server/payments/port";
import type { WaitingPayments } from "@/server/payments/waiting-payments";
import type { SupportedCountry } from "@/server/phone/countries";
import type { StellarNetwork } from "@/server/stellar/network";
import type { RegistrationService } from "@/server/users/registration";
import type { UserRepository } from "@/server/users/user-repository";

/** One request from any gateway, already translated by its adapter. */
export interface UssdRequest {
  /** Adapter name; session ids are unique per provider. */
  readonly provider: string;
  readonly sessionId: string;
  /** As supplied by the network (or the simulator). Never taken from menu input. */
  readonly phoneNumber: string;
  /** The user's latest input only; "" for the initial dial. */
  readonly input: string;
}

export interface UssdResponse {
  /** CON keeps the session open for input; END closes it. */
  readonly type: "CON" | "END";
  readonly message: string;
}

export interface EngineDeps {
  readonly sessions: SessionService;
  readonly auth: Pick<AuthService, "login" | "verifyTransactionPin" | "changePin">;
  readonly registration: Pick<RegistrationService, "register" | "ensureWallet">;
  readonly pins: Pick<PinService, "createPinHash" | "confirmsHash">;
  readonly users: UserRepository;
  readonly balances: BalanceReader;
  readonly history: HistoryReader;
  readonly payments: PaymentsPort;
  /** Closed-beta registration gate. Absent means open registration. */
  readonly access?: { canRegister(e164: string): boolean };
  /** Money sent to numbers that haven't joined yet. Absent means that is turned off. */
  readonly waiting?: Pick<WaitingPayments, "summaryFor" | "claimFor">;
  /** Optional: pulls new deposits for a user before history is shown. */
  readonly deposits?: { syncUser(userId: string): Promise<unknown> };
  readonly pinPolicy: { readonly minLength: number; readonly maxLength: number };
  readonly network: StellarNetwork;
  readonly log?: (message: string) => void;
  readonly clock?: () => Date;
}

export interface FlowContext {
  readonly deps: EngineDeps;
  readonly session: UssdSession;
  readonly data: SessionData;
  readonly phone: { readonly e164: string; readonly country: SupportedCountry };
  /** Set once the PIN was verified in this session. */
  readonly userId: string | null;
}

export type Step =
  /** Show another screen. `data` is merged into session data unless `clear` is set. */
  | { readonly kind: "goto"; readonly state: string; readonly data?: SessionData; readonly clear?: boolean; readonly notice?: string }
  | { readonly kind: "end"; readonly text: string };

export interface StateHandler {
  /** "required": only reachable after login. */
  readonly auth: "none" | "required";
  prompt(ctx: FlowContext): string | Promise<string>;
  onInput(ctx: FlowContext, input: string): Step | Promise<Step>;
}

export const goto = (state: string, opts: Omit<Extract<Step, { kind: "goto" }>, "kind" | "state"> = {}): Step => ({
  kind: "goto",
  state,
  ...opts,
});
export const end = (text: string): Step => ({ kind: "end", text });
