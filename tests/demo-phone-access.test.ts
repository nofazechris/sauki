import { beforeAll, describe, expect, it, vi } from "vitest";
import { mayUseDemoPhone, personalAccessKey } from "@/server/auth/demo-phone-access";

const MASTER = "operator-key-for-tests-only";
const ADA = "+2348031234567";
const BOLA = "+2348121239876";
const NOT_INVITED = "+2348021234567";
const lock = { accessKey: MASTER, invitedNumbers: [ADA, BOLA] };

const dialled: string[] = [];
vi.mock("@/server/services", () => ({
  getServices: async () => ({
    engine: {
      handle: async (r: { phoneNumber: string }) => {
        dialled.push(r.phoneNumber);
        return { type: "CON", message: "Welcome to Sauki" };
      },
    },
  }),
}));

describe("demo phone access", () => {
  const adasKey = personalAccessKey(MASTER, ADA);

  it("lets the operator's key dial as any number", () => {
    for (const n of [ADA, BOLA, NOT_INVITED]) expect(mayUseDemoPhone(MASTER, n, lock)).toBe(true);
  });

  it("lets a personal key dial as its own number only, however it is written", () => {
    expect(mayUseDemoPhone(adasKey, ADA, lock)).toBe(true);
    expect(mayUseDemoPhone(adasKey, "+234 803 123 4567", lock)).toBe(true);
    expect(mayUseDemoPhone(adasKey, BOLA, lock)).toBe(false);
    expect(mayUseDemoPhone(adasKey, NOT_INVITED, lock)).toBe(false);
    expect(mayUseDemoPhone(adasKey, `${ADA},${BOLA}`, lock)).toBe(false);
    expect(mayUseDemoPhone(adasKey, "", lock)).toBe(false);
  });

  it("ends a personal key when the number leaves the invite list or the operator's key changes", () => {
    expect(mayUseDemoPhone(adasKey, ADA, { ...lock, invitedNumbers: [BOLA] })).toBe(false);
    expect(mayUseDemoPhone(adasKey, ADA, { ...lock, accessKey: `${MASTER}-2` })).toBe(false);
  });

  it("refuses missing, cut and wrong keys, and never shows the operator's key in a personal one", () => {
    for (const k of [null, "", "wrong", adasKey.slice(0, -1), `${adasKey}x`]) expect(mayUseDemoPhone(k, ADA, lock)).toBe(false);
    expect(adasKey).toMatch(/^[\w-]{43}$/);
    expect(adasKey).not.toContain(MASTER);
  });

  describe("through the real route", () => {
    let route: typeof import("@/app/api/simulator/route");
    beforeAll(async () => {
      process.env.DATABASE_URL = "pglite:.pglite-never-opened";
      process.env.DEV_SIGNER_MASTER_KEY = Buffer.alloc(32, 1).toString("base64");
      process.env.PLATFORM_FUNDING_SECRET = (await import("@stellar/stellar-sdk")).Keypair.random().secret();
      process.env.SIMULATOR_ACCESS_KEY = MASTER;
      process.env.BETA_INVITED_NUMBERS = "0803 123 4567, 08121239876";
      route = await import("@/app/api/simulator/route");
    });
    const dial = async (key: string | null, body: unknown) => {
      const headers = { "content-type": "application/json", ...(key ? { "x-simulator-key": key } : {}) };
      return (await route.POST(new Request("http://localhost/api/simulator", { method: "POST", headers, body: JSON.stringify(body) }))).status;
    };
    const as = (phoneNumber: string) => ({ sessionId: "session-1234", phoneNumber, input: "" });

    it("reaches Sauki with a matching key and stops everything else before it", async () => {
      expect(await dial(adasKey, as(ADA))).toBe(200);
      expect(await dial(MASTER, as(BOLA))).toBe(200);
      expect(dialled).toEqual([ADA, BOLA]);

      expect(await dial(adasKey, as(BOLA))).toBe(401);
      expect(await dial(null, as(ADA))).toBe(401);
      expect(await dial(personalAccessKey(MASTER, NOT_INVITED), as(NOT_INVITED))).toBe(401);
      expect(await dial(adasKey, { nonsense: true })).toBe(401);
      expect(await dial(MASTER, { nonsense: true })).toBe(400);
      expect(dialled).toHaveLength(2);
    });
  });
});
