import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Nunito, Nunito_Sans } from "next/font/google";
import { cookies } from "next/headers";
import { ToastProvider } from "@/components/ui/Toast";
import { THEME_COOKIE, parseTheme } from "@/lib/theme";
import "./globals.css";

// Bakom's own type (from the previous COMINT): Nunito headings, Nunito Sans text, JetBrains Mono numbers.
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

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="id" data-theme={theme} className={`${nunito.variable} ${nunitoSans.variable} ${mono.variable}`}>
      <body className="min-h-dvh">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
