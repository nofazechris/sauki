import type { SessionData } from "@/server/auth/sessions";
import { normalizePhoneNumber } from "@/server/phone/normalize";
import { mainStates } from "@/server/ussd/flows/main";
import { onboardingStates } from "@/server/ussd/flows/onboarding";
import { sendStates } from "@/server/ussd/flows/send";
import { lines, sanitizeInput } from "@/server/ussd/text";
import type { EngineDeps, FlowContext, StateHandler, Step, UssdRequest, UssdResponse } from "@/server/ussd/types";

export const START_STATE = "START";

const MSG = {
  unsupported: "Sorry, this service is not yet available for your phone number.",
  expired: "Your session has expired. Please dial again.",
  error: "Sorry, something went wrong. Please try again later. No money was moved.",
  busy: "Your previous request is still being processed. Please dial again.",
} as const;

/**
 * Provider-independent USSD state machine (PRD §14). The browser simulator and every
 * gateway adapter call `handle`, so there is exactly one implementation of the menus.
 * All state lives in PostgreSQL, so any server instance can answer any request.
 */
export class UssdEngine {
  private readonly states: Record<string, StateHandler>;

  constructor(private readonly deps: EngineDeps) {
    this.states = { ...onboardingStates, ...mainStates, ...sendStates };
  }

  async handle(req: UssdRequest): Promise<UssdResponse> {
    try {
      return await this.process(req);
    } catch (err) {
      // Never expose internals to the handset. Log the error class only.
      (this.deps.log ?? console.error)(`[ussd] ${err instanceof Error ? err.name : "error"} in session ${req.sessionId}`);
      return { type: "END", message: MSG.error };
    }
  }

  private async process(req: UssdRequest): Promise<UssdResponse> {
    const phone = normalizePhoneNumber(req.phoneNumber);
    if (!phone.ok) return { type: "END", message: MSG.unsupported };

    const lookup = await this.deps.sessions.startOrResume({ provider: req.provider, sessionId: req.sessionId }, phone.e164, START_STATE);
    if (lookup.status === "expired") return { type: "END", message: MSG.expired };
    if (lookup.status === "mismatch") return { type: "END", message: MSG.error };

    const session = lookup.session;
    const input = sanitizeInput(req.input);
    const ctx: FlowContext = {
      deps: this.deps,
      session,
      data: (session.sessionData ?? {}) as SessionData,
      phone: { e164: phone.e164, country: phone.country },
      userId: session.userId,
    };

    // First request of a dial with no input: show the welcome screen.
    if (lookup.isNew && input === "") return this.show(ctx, { kind: "goto", state: START_STATE });

    const handler = this.stateFor(ctx);
    if (!handler) return this.finish(ctx, MSG.expired);
    return this.show(ctx, await handler.onInput(ctx, input));
  }

  private stateFor(ctx: FlowContext): StateHandler | null {
    const handler = this.states[ctx.session.currentState];
    if (!handler) return null;
    if (handler.auth === "required" && !ctx.userId) return null;
    return handler;
  }

  private async show(ctx: FlowContext, step: Step): Promise<UssdResponse> {
    if (step.kind === "end") return this.finish(ctx, step.text);

    const target = this.states[step.state];
    if (!target) throw new Error(`Unknown USSD state ${step.state}`);
    const data: SessionData = step.clear ? { ...(step.data ?? {}) } : { ...ctx.data, ...(step.data ?? {}) };
    const nextCtx: FlowContext = { ...ctx, data };
    // A state reached right after login sees the logged-in user.
    const fresh = await this.deps.sessions.update(ctx.session, step.state, data);
    if (!fresh) {
      // Expired, or a duplicate request already moved this session on (compare-and-set lost).
      return { type: "END", message: ctx.session.expiresAt <= (this.deps.clock?.() ?? new Date()) ? MSG.expired : MSG.busy };
    }

    const prompt = await target.prompt({ ...nextCtx, session: fresh, userId: fresh.userId });
    return { type: "CON", message: lines(step.notice, prompt) };
  }

  private async finish(ctx: FlowContext, text: string): Promise<UssdResponse> {
    await this.deps.sessions.end(ctx.session);
    return { type: "END", message: text };
  }
}
