import type { ReactNode } from "react";
import { BrandLockup } from "@/components/shell/BrandMark";

/** Unauthenticated screens: login, MFA, MFA setup. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-[420px]">
        <div className="mb-8 flex justify-center">
          <BrandLockup />
        </div>
        <div className="rounded-[var(--radius-lg)] border border-line bg-surface p-6 shadow-2 md:p-8">{children}</div>
        <p className="mt-6 text-center text-xs text-fg-subtle">
          Badan Komunikasi Pemerintah RI · Kedeputian I — Monitoring &amp; Narasi
          <br />
          Akses terbatas. Setiap aktivitas dicatat.
        </p>
      </div>
    </div>
  );
}
