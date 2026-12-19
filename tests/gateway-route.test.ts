import { beforeAll, describe, expect, it } from "vitest";

const SECRET = "gateway-secret-for-tests-only";
type Route = typeof import("@/app/api/ussd/[provider]/route");

/** Every refusal must happen before the engine or the database is touched. */
describe("USSD gateway webhook", () => {
  let route: Route;

  beforeAll(async () => {
    process.env.DATABASE_URL = "pglite:.pglite-never-opened";
    process.env.DEV_SIGNER_MASTER_KEY = Buffer.alloc(32, 1).toString("base64");
    process.env.PLATFORM_FUNDING_SECRET = (await import("@stellar/stellar-sdk")).Keypair.random().secret();
    process.env.USSD_WEBHOOK_SECRET = SECRET;
    route = await import("@/app/api/ussd/[provider]/route");
  });

  const post = (provider: string, init: { secret?: string; query?: string; fields?: Record<string, string> } = {}) =>
    route.POST(
      new Request(`http://localhost/api/ussd/${provider}${init.query ?? ""}`, {
        method: "POST",
        headers: init.secret ? { "x-ussd-secret": init.secret } : {},
        body: new URLSearchParams(init.fields ?? {}),
      }),
      { params: Promise.resolve({ provider }) },
    );

  it("refuses requests without the shared secret, so nobody can pose as a phone number", async () => {
    const fields = { sessionId: "s1", phoneNumber: "+2348031234567", text: "" };
    expect((await post("form", { fields })).status).toBe(401);
    expect((await post("form", { fields, secret: "wrong" })).status).toBe(401);
    expect((await post("form", { fields, query: "?secret=wrong" })).status).toBe(401);
  });

  it("refuses unknown providers and incomplete requests", async () => {
    expect((await post("nope", { secret: SECRET })).status).toBe(404);
    expect((await post("form", { secret: SECRET, fields: { text: "1" } })).status).toBe(400);
    expect((await post("form", { query: `?secret=${SECRET}`, fields: { sessionId: "s1" } })).status).toBe(400);
  });
});
