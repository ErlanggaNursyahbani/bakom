import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { JetBrains_Mono, Nunito, Nunito_Sans } from "next/font/google";
import { ToastProvider } from "@/components/ui/Toast";
import { THEME_COOKIE } from "@/lib/theme";
import "./globals.css";

// OLR build root layout: layout.tsx without the cookie read, so every page is static and renders in the browser.
const nunito = Nunito({ variable: "--font-nunito", subsets: ["latin"], weight: ["700", "800", "900"], display: "swap" });
const nunitoSans = Nunito_Sans({ variable: "--font-nunito-sans", subsets: ["latin"], display: "swap" });
const mono = JetBrains_Mono({ variable: "--font-jetbrains-mono", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: { default: "Bakom COMINT", template: "%s · Bakom COMINT" },
  description: "Monitoring & narasi komunikasi pemerintah — Bakom RI, Kedeputian I.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#050c17" },
    { media: "(prefers-color-scheme: dark)", color: "#050c17" },
  ],
};

// Before first paint: the theme cookie (parseTheme: only "light" switches from the dark default). No flash.
const THEME_SCRIPT = `document.documentElement.dataset.theme=/(?:^|; )${THEME_COOKIE}=light(?:;|$)/.test(document.cookie)?"light":"dark"`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id" data-theme="dark" suppressHydrationWarning className={`${nunito.variable} ${nunitoSans.variable} ${mono.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-dvh">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
