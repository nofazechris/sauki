import type { UssdRequest, UssdResponse } from "@/server/ussd/types";

/**
 * Translates one gateway provider's HTTP format to and from the engine's. Adding a provider
 * means adding an adapter here; the engine and menus do not change (PRD §14.1).
 */
export interface GatewayAdapter {
  readonly name: string;
  parse(req: Request): Promise<UssdRequest | null>;
  format(res: UssdResponse): Response;
}

/** Latest entry of a cumulative "1*2*0803…" input string. */
export function latestInput(cumulative: string): string {
  if (!cumulative) return "";
  const parts = cumulative.split("*");
  return parts[parts.length - 1] ?? "";
}

/**
 * The form-encoded convention used by many African USSD aggregators: POST fields
 * `sessionId`, `phoneNumber`, `serviceCode`, `text` (all inputs so far joined by "*"),
 * answered with plain text starting "CON " (continue) or "END " (close).
 * Reference adapter until a provider is selected; verify field names against their docs.
 */
export const formUrlEncodedAdapter: GatewayAdapter = {
  name: "form",
  async parse(req) {
    const form = await req.formData().catch(() => null);
    if (!form) return null;
    const sessionId = form.get("sessionId");
    const phoneNumber = form.get("phoneNumber");
    const text = form.get("text") ?? "";
    if (typeof sessionId !== "string" || typeof phoneNumber !== "string" || typeof text !== "string") return null;
    if (!sessionId || sessionId.length > 128 || phoneNumber.length > 32 || text.length > 1024) return null;
    return { provider: "form", sessionId, phoneNumber, input: latestInput(text) };
  },
  format(res) {
    return new Response(`${res.type} ${res.message}`, { headers: { "content-type": "text/plain; charset=utf-8" } });
  },
};

export const GATEWAY_ADAPTERS: Readonly<Record<string, GatewayAdapter>> = {
  [formUrlEncodedAdapter.name]: formUrlEncodedAdapter,
};
