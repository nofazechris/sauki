import type { Metadata } from "next";
import { getConfig, getSimulatorAccessKey } from "@/server/config/env";
import { SiteFooter, SiteHeader } from "../site-chrome";
import { Simulator } from "../simulator";

// Ready-made and served from the visitor's nearest location, then refreshed in the background.
// It only depends on the server's settings, never on who is asking.
export const revalidate = 300;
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
      <SiteHeader demo={network !== "public"} />
      <main className="px-[max(5vw,16px)] pb-16 pt-12">
        <div className="mx-auto max-w-[1240px]">
          <h1 className="text-[clamp(2rem,4vw,2.8rem)] font-extrabold leading-[1.05] tracking-tight">Dial it in your browser</h1>
          <p className="mt-3 max-w-[64ch] text-mute">
            {network === "public"
              ? "Every account and payment here is real Stellar mainnet activity, with real money."
              : "Every account and payment here is a real Stellar Testnet record, made with test money."}{" "}
            On a real network your number comes from the SIM. Here you choose it, and the code works on this page only for now.
          </p>
          <div className="mt-8">
            {!config ? (
              <p className="border-l-4 border-signal bg-panel p-4">
                The server is not configured. Stop it and run <code>npm run demo</code>, which creates the settings and starts again.
              </p>
            ) : config.ussd.simulatorEnabled ? (
              <Simulator serviceCode={config.ussd.serviceCode} network={network} needsKey={getSimulatorAccessKey() !== null} />
            ) : (
              <p className="text-mute">The demo phone is turned off on this server.</p>
            )}
          </div>
        </div>
      </main>
      <SiteFooter demo={network !== "public"} />
    </>
  );
}
