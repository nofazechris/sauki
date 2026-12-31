import { sharedSecretMatches } from "@/server/auth/shared-secret";
import { getUssdWebhookSecret } from "@/server/config/env";
import { settleAfterResponse } from "@/server/after-response";
import { getServices } from "@/server/services";
import { GATEWAY_ADAPTERS } from "@/server/ussd/adapters";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * USSD gateway webhook: POST /api/ussd/<adapter>. Uses the same engine as the simulator.
 * Refused (503) until USSD_WEBHOOK_SECRET is set, and (401) without the matching secret,
 * because the phone number in the request is trusted as the caller's identity.
 */
export async function POST(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const adapter = GATEWAY_ADAPTERS[provider];
  if (!adapter) return new Response("Unknown provider", { status: 404 });

  const secret = getUssdWebhookSecret();
  if (!secret) return new Response("USSD webhook is not configured", { status: 503 });
  const given = req.headers.get("x-ussd-secret") ?? new URL(req.url).searchParams.get("secret");
  if (!sharedSecretMatches(secret, given)) return new Response("Unauthorized", { status: 401 });

  const ussdRequest = await adapter.parse(req);
  if (!ussdRequest) return new Response("Bad request", { status: 400 });

  const { engine, payments, sessions, waiting } = await getServices();
  settleAfterResponse({ payments, sessions, waiting });
  return adapter.format(await engine.handle(ussdRequest));
}
