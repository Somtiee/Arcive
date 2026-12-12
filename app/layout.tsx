import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { cookies } from "next/headers";

import { Providers } from "@/components/providers";
import { ThemeScript } from "@/components/theme/theme-provider";
import { getDefaultTier, NETWORK_COOKIE, tierFromCookieValue } from "@/lib/config/networks";

import "./globals.css";

const sans = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "ARCIVE | Storage you own, access you can prove",
    template: "%s · ARCIVE",
  },
  description:
    "ARCIVE is a decentralized storage product on Sui and Walrus, with wallet-native sharing and verifiable on-chain actions.",
  applicationName: "ARCIVE",
  authors: [{ name: "ARCIVE" }],
  keywords: ["Walrus", "Sui", "Arc", "decentralized storage", "ARCIVE"],
  openGraph: {
    title: "ARCIVE",
    description: "Private storage. Programmable access. Verifiable payments.",
    type: "website",
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // The server renders with the deployment's default network. When the user switched to the other one, the
  // app renders in the browser only, so no page ever shows the wrong network on first paint.
  const choice = tierFromCookieValue((await cookies()).get(NETWORK_COOKIE)?.value);
  const clientOnly = choice !== null && choice !== getDefaultTier();
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className="font-sans antialiased">
        <Providers clientOnly={clientOnly}>
          <div className="relative flex min-h-screen flex-col">{children}</div>
        </Providers>
      </body>
    </html>
  );
}
