import type { Metadata } from "next";
import { Inter } from "next/font/google";

import { Providers } from "@/components/providers";

import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "DecenDrive",
  description: "Privacy-first decentralized personal cloud on Sui Mainnet.",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className={inter.className}>
        <Providers>
          <div className="min-h-screen">
            {children}
            <footer className="border-t border-border/60 px-4 py-4 text-center text-xs text-muted-foreground">
              Private storage · Programmable access · Verifiable payments
            </footer>
          </div>
        </Providers>
      </body>
    </html>
  );
}
