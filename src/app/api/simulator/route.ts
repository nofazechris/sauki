import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { mayUseDemoPhone } from "@/server/auth/demo-phone-access";
import { getConfig, getSimulatorAccessKey } from "@/server/config/env";
import { settleAfterResponse } from "@/server/after-response";
import { getDb } from "@/server/db/client";
import { getServices } from "@/server/services";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const body = z.object({
  sessionId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/),
  phoneNumber: z.string().min(4).max(32),
  input: z.string().max(64),
});

/**
 * The demo phone calls this as it opens. A server that has been idle needs a few seconds to start
 * and reach the database, and this gets that done before the first dial. It says nothing back.
 */
export async function GET() {
  try {
    await Promise.all([getServices(), getDb().then((db) => db.execute(sql`select 1`))]);
  } catch {
    // The dial itself reports any problem.
  }
  return new Response(null, { status: 204 });
}

/**
 * Browser USSD simulator endpoint (PRD §14.2). It calls the SAME engine and services as the
 * real gateway webhook; there is no separate fake payment engine. In place of the mobile
 * network, the simulator supplies the phone number, so it is only enabled on Testnet by default.
 * With SIMULATOR_ACCESS_KEY set (required on mainnet), requests must carry it in x-simulator-key,
 * or the personal key of the invited number they dial from.
 */
export async function POST(req: Request) {
  if (!getConfig().ussd.simulatorEnabled) return NextResponse.json({ error: "Simulator disabled" }, { status: 404 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  const accessKey = getSimulatorAccessKey();
  if (accessKey) {
    const given = req.headers.get("x-simulator-key");
    const { invitedNumbers } = getConfig().access;
    if (!mayUseDemoPhone(given, parsed.data?.phoneNumber ?? "", { accessKey, invitedNumbers })) {
      return NextResponse.json({ error: "Access key required" }, { status: 401 });
    }
  }
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const { engine, payments, sessions, waiting } = await getServices();
  settleAfterResponse({ payments, sessions, waiting });
  const res = await engine.handle({ provider: "simulator", ...parsed.data });
  return NextResponse.json(res);
}
