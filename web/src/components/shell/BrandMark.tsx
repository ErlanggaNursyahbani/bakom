import Image from "next/image";
import { cn } from "@/lib/cn";

export const BRAND_ALT = "Badan Komunikasi Pemerintah Republik Indonesia";

/**
 * Sidebar brand block (CLAUDE.md, docs/reference/sidebar-brand.png): seal + eyebrow + COMINT + subtitle,
 * set on the navy nav surface. Never recolour or crop the seal. `compact` = seal only.
 */
export function BrandMark({ compact = false, textClassName }: { compact?: boolean; textClassName?: string }) {
  return (
    <span className="inline-flex items-center gap-3">
      <Image src="/brand/bakom-seal.png" alt={BRAND_ALT} width={48} height={48} className="size-12 shrink-0" priority />
      {!compact && (
        <span className={cn("min-w-0", textClassName)}>
          <span className="block text-xs leading-4 font-bold tracking-[0.14em] text-nav-accent uppercase">
            {"Bakom\u00a0RI · Kedeputian\u00a0I"}
          </span>
          <span translate="no" className="mt-0.5 block text-2xl leading-7 font-black tracking-[0.04em] text-nav-fg">
            COMINT
          </span>
          <span className="mt-1 block text-xs leading-4 text-nav-fg-muted">
            Communication Intelligence Command Center
          </span>
        </span>
      )}
    </span>
  );
}

/** Seal + "Badan Komunikasi Pemerintah · Republik Indonesia" lockup (login page, PDF header). */
export function BrandLockup({ width = 220 }: { width?: number }) {
  return (
    <Image
      src="/brand/bakom-lockup.png"
      alt={BRAND_ALT}
      width={width}
      height={Math.round((width * 298) / 669)}
      priority
    />
  );
}
