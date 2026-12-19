import { NextResponse } from "next/server";
import { z } from "zod";
import { getConfig } from "@/server/config/env";
import { TestnetFaucet } from "@/server/demo/testnet-faucet";
import { normalizePhoneNumber } from "@/server/phone/normalize";
import { getServices } from "@/server/services";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const body = z.object({ phoneNumber: z.string().min(4).max(32) });
const state = globalThis as unknown as { __faucet?: TestnetFaucet };

/**
 * TESTNET-ONLY demo helper: sends test XLM and USDC from a throwaway "external wallet" to a
 * registered number's own Stellar address. Available only while the simulator is enabled on
 * Testnet. It never touches user keys; the funds arrive as an ordinary on-chain deposit.
 */
export async function POST(req: Request) {
  const config = getConfig();
  if (!config.ussd.simulatorEnabled || config.stellar.network !== "testnet") {
    return NextResponse.json({ error: "Not available" }, { status: 404 });
  }
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const phone = normalizePhoneNumber(parsed.data.phoneNumber);
  if (!phone.ok) return NextResponse.json({ error: "Enter a valid Nigerian number" }, { status: 400 });

  const { users, gateway, deposits } = await getServices();
  const user = await users.findByPhone(phone.e164);
  const wallet = user ? await users.findWallet(user.id) : null;
  if (!user || !wallet || wallet.provisioningStatus !== "active") {
    return NextResponse.json({ error: "Register this number first" }, { status: 404 });
  }

  state.__faucet ??= new TestnetFaucet(gateway);
  try {
    const result = await state.__faucet.fund(wallet.stellarPublicKey);
    await deposits.syncUser(user.id).catch(() => undefined);
    return NextResponse.json(result);
  } catch (err) {
    const cooldown = err instanceof Error && err.message === "cooldown";
    return NextResponse.json(
      { error: cooldown ? "Already funded in the last minute. Try again shortly." : "Testnet is busy. Try again." },
      { status: cooldown ? 429 : 502 },
    );
  }
}
