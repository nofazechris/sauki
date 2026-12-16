import { timingSafeEqual } from "node:crypto";
import { getUssdWebhookSecret } from "@/server/config/env";
import { getServices } from "@/server/services";
import { GATEWAY_ADAPTERS } from "@/server/ussd/adapters";

export const dynamic = "force-dynamic";

function secretMatches(expected: string, given: string | null): boolean {
  if (!given) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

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
  if (!secretMatches(secret, given)) return new Response("Unauthorized", { status: 401 });

  const ussdRequest = await adapter.parse(req);
  if (!ussdRequest) return new Response("Bad request", { status: 400 });

  const { engine } = await getServices();
  return adapter.format(await engine.handle(ussdRequest));
}
