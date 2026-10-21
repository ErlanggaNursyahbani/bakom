import type { ReactNode } from "react";
import { BrandLockup } from "@/components/shell/BrandMark";

/** Unauthenticated screens: login, MFA, MFA setup. Navy brand panel (≥ 1024px) + letterhead card. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <aside className="hidden flex-col justify-between bg-nav p-10 text-nav-fg lg:flex xl:p-14">
        <p className="text-xs font-bold tracking-[0.14em] text-nav-accent uppercase">Bakom RI · Kedeputian I</p>
        <div>
          <p translate="no" className="text-[88px] leading-none font-black tracking-[0.02em] xl:text-[112px]">
            COMINT
          </p>
          <p className="mt-4 max-w-[22ch] text-xl leading-8 text-nav-fg-muted">Communication Intelligence Command Center</p>
          <div aria-hidden className="mt-10 h-px w-24 bg-nav-accent/60" />
          <p className="mt-6 max-w-[36ch] text-base text-nav-fg-muted">Monitoring isu, tokoh, dan media untuk narasi komunikasi pemerintah.</p>
        </div>
        <p className="meta text-nav-fg-muted!">Akses terbatas · Setiap aktivitas dicatat</p>
      </aside>

      <main className="flex flex-col items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-[420px]">
          <div className="overflow-hidden rounded-[var(--radius-lg)] border border-line bg-surface shadow-2">
            {/* The official lockup ships on white paper: give it a white letterhead band in both themes. */}
            <div className="flex justify-center border-b border-line bg-white px-6 py-5">
              <BrandLockup width={208} />
            </div>
            <div className="p-6 md:p-8">{children}</div>
          </div>
          <p className="mt-6 text-center text-xs leading-5 text-fg-subtle lg:hidden">
            Badan Komunikasi Pemerintah RI · Kedeputian I
            <br />
            Akses terbatas. Setiap aktivitas dicatat.
          </p>
        </div>
      </main>
    </div>
  );
}
