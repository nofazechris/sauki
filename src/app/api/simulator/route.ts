import { NextResponse } from "next/server";
import { z } from "zod";
import { sharedSecretMatches } from "@/server/auth/shared-secret";
import { getConfig, getSimulatorAccessKey } from "@/server/config/env";
import { settleAfterResponse } from "@/server/after-response";
import { getServices } from "@/server/services";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const body = z.object({
  sessionId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/),
  phoneNumber: z.string().min(4).max(32),
  input: z.string().max(64),
});

/**
 * Browser USSD simulator endpoint (PRD §14.2). It calls the SAME engine and services as the
 * real gateway webhook; there is no separate fake payment engine. In place of the mobile
 * network, the simulator supplies the phone number, so it is only enabled on Testnet by default.
 * With SIMULATOR_ACCESS_KEY set (required on mainnet), requests must carry it in x-simulator-key.
 */
export async function POST(req: Request) {
  if (!getConfig().ussd.simulatorEnabled) return NextResponse.json({ error: "Simulator disabled" }, { status: 404 });
  const accessKey = getSimulatorAccessKey();
  if (accessKey && !sharedSecretMatches(accessKey, req.headers.get("x-simulator-key"))) {
    return NextResponse.json({ error: "Access key required" }, { status: 401 });
  }
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const { engine, payments, sessions } = await getServices();
  settleAfterResponse({ payments, sessions });
  const res = await engine.handle({ provider: "simulator", ...parsed.data });
  return NextResponse.json(res);
}
