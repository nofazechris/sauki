import type { Metadata, Viewport } from "next";
import { Archivo, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

// Not preloaded: text shows at once in a system font, and /phone never needs these at all.
const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], preload: false, variable: "--font-archivo" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "600"], preload: false, variable: "--font-plex-mono" });

export const metadata: Metadata = {
  title: { default: "Sauki: dollars on any phone", template: "%s · Sauki" },
  description:
    "Hold and send digital dollars (USDC) on Stellar from any Nigerian mobile phone by dialling a USSD code. No app, no mobile data.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0b0b0c",
  colorScheme: "dark",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${archivo.variable} ${plexMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
