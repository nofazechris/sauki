import type { Metadata, Viewport } from "next";
import { getConfig, getSimulatorAccessKey } from "@/server/config/env";
import { PocketPhone } from "./pocket-phone";

// Ready-made and served from the visitor's nearest location, then refreshed in the background.
// It only depends on the server's settings, never on who is asking.
export const revalidate = 300;

export const metadata: Metadata = {
  title: "Phone",
  description: "Sauki's demo phone, full screen.",
  robots: { index: false },
  // Added to the Home Screen, it opens like an app, without the browser's bars.
  appleWebApp: { capable: true, title: "Sauki", statusBarStyle: "black-translucent" },
  other: { "apple-mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#000000",
  colorScheme: "dark",
};

/** The demo phone without a drawn phone around it, for dialling Sauki on a real one. */
export default function PhonePage() {
  let phone: { serviceCode: string; explorer: "public" | "testnet"; needsKey: boolean } | null = null;
  try {
    const config = getConfig();
    if (config.ussd.simulatorEnabled) {
      phone = {
        serviceCode: config.ussd.serviceCode,
        explorer: config.stellar.network === "public" ? "public" : "testnet",
        needsKey: getSimulatorAccessKey() !== null,
      };
    }
  } catch {
    // Unconfigured server: say so below.
  }
  if (!phone) return <p className="p-8 text-mute">The demo phone is turned off on this server.</p>;
  return <PocketPhone {...phone} />;
}
