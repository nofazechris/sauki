import type { Metadata } from "next";
import { getConfig, getSimulatorAccessKey } from "@/server/config/env";
import { SiteFooter, SiteHeader } from "../site-chrome";
import { Simulator } from "../simulator";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Demo" };

export default function DemoPage() {
  let config: ReturnType<typeof getConfig> | null = null;
  try {
    config = getConfig();
  } catch {
    config = null;
  }
  const network = config?.stellar.network ?? "testnet";

  return (
    <>
      <SiteHeader testnet={network !== "public"} />
      <main className="px-[max(5vw,16px)] pb-16 pt-6">
        <div className="mx-auto max-w-[1240px]">
          <h1 className="text-[clamp(2rem,4vw,2.8rem)] font-extrabold leading-[1.05] tracking-tight">Dial it in your browser</h1>
          <p className="mt-3 max-w-[64ch] text-mute">
            This phone talks to the same backend a mobile network would. Every account, balance and payment is real Stellar{" "}
            {network === "public" ? "mainnet activity, with real money." : "Testnet activity."} On a real network the number comes from the SIM; here you choose it, so this page is a test tool.
            The code below works on this phone only, not on your own phone yet.
          </p>
          <div className="mt-8">
            {!config ? (
              <p className="border-l-4 border-signal bg-panel p-4">
                The server is not configured. Copy <code>.env.example</code> to <code>.env.local</code>, run <code>npm run setup:dev</code>, and restart.
              </p>
            ) : config.ussd.simulatorEnabled ? (
              <Simulator serviceCode={config.ussd.serviceCode} network={network} needsKey={getSimulatorAccessKey() !== null} />
            ) : (
              <p className="text-mute">The demo phone is turned off on this server.</p>
            )}
          </div>
        </div>
      </main>
      <SiteFooter testnet={network !== "public"} />
    </>
  );
}
