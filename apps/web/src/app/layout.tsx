import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import type { ReactNode } from "react";
import { copy } from "@/copy";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap" });

export const metadata: Metadata = {
  title: { default: copy.site.title, template: "%s · Reprise" },
  description: copy.site.description,
  metadataBase: new URL("https://reprise-dun.vercel.app"),
  openGraph: { title: copy.site.title, description: copy.site.description, type: "website" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrains.variable}`}>
      <body className="min-h-dvh">
        <div role="note" className="border-b border-line bg-panel px-4 py-2 text-center font-mono text-[11px] uppercase tracking-wide text-muted">
          {copy.site.testnetBanner}
        </div>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xs focus:bg-indigo focus:px-4 focus:py-2 focus:text-ink">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
