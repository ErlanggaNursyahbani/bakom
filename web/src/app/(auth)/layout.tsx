import type { ReactNode } from "react";
import { Chip } from "@/components/ui/Chip";
import { BrandLockup } from "@/components/shell/BrandMark";

const FEATURES: [string, string][] = [
  ["Viral Meter", "isu nasional & K/L"],
  ["Brief harian", "& generator laporan"],
  ["Register pernyataan", "pejabat & instansi"],
];

/** The official lockup ships on white paper: it always sits on a white tile, in both themes. */
function LockupTile({ width }: { width: number }) {
  return (
    <div className="inline-flex rounded-[var(--radius-lg)] bg-white px-4 py-3 shadow-2">
      <BrandLockup width={width} />
    </div>
  );
}

/**
 * Unauthenticated screens (login, MFA, MFA setup), after the old COMINT login: brand column on the left
 * (≥ 1024px), the console card on the right, over a faint grid on the command-center canvas.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-h-dvh overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-50 [background-image:linear-gradient(var(--line)_1px,transparent_1px),linear-gradient(90deg,var(--line)_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_at_30%_40%,black,transparent_75%)]"
      />
      <div className="relative mx-auto grid min-h-dvh w-full max-w-6xl items-center gap-12 px-4 py-10 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:gap-16">
        <aside className="hidden lg:block">
          <LockupTile width={220} />
          <p className="eyebrow mt-8">Badan Komunikasi Pemerintah RI · Kedeputian I</p>
          <p translate="no" className="mt-3 font-display text-[88px] leading-none font-black tracking-[0.04em] text-fg xl:text-[104px]">
            COMINT
          </p>
          <p className="mt-3 text-lg text-fg-muted">Communication Intelligence Command Center</p>
          <ul className="mt-8 flex max-w-md flex-col gap-2.5">
            {FEATURES.map(([strong, rest]) => (
              <li key={strong} className="flex items-center gap-3 rounded-[var(--radius-md)] border border-line bg-panel px-4 py-3 text-base text-fg-muted">
                <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-accent" />
                <span>
                  <strong className="font-display font-extrabold text-fg">{strong}</strong> {rest}
                </span>
              </li>
            ))}
          </ul>
          <Chip tone="negative" className="mt-8 tracking-[0.08em] uppercase">
            Dokumen internal · Akses terbatas
          </Chip>
        </aside>

        <main className="mx-auto w-full max-w-[440px]">
          <div className="mb-6 flex justify-center lg:hidden">
            <LockupTile width={200} />
          </div>
          <div className="rounded-[var(--radius-lg)] border border-accent-line bg-surface-2 p-6 shadow-[var(--glow),var(--shadow-3)] md:p-8">
            <p className="mb-3 flex items-center gap-2 font-mono text-xs font-semibold tracking-[0.16em] text-accent-fg uppercase">
              <span aria-hidden className="size-2 rounded-full bg-accent" />
              Konsol aman
            </p>
            {children}
            <p className="meta mt-6 text-center">Bakom RI · COMINT · setiap aktivitas dicatat</p>
          </div>
          <p className="mt-6 text-center text-xs leading-5 text-fg-subtle lg:hidden">
            Badan Komunikasi Pemerintah RI · Kedeputian I
            <br />
            Dokumen internal. Akses terbatas.
          </p>
        </main>
      </div>
    </div>
  );
}
