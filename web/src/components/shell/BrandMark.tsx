import Image from "next/image";
import { cn } from "@/lib/cn";

export const BRAND_ALT = "Badan Komunikasi Pemerintah Republik Indonesia";

/**
 * Sidebar brand block (CLAUDE.md, docs/reference/sidebar-brand.png): the seal on the left; beside it the teal
 * eyebrow (wrapping over two lines), the COMINT wordmark and the two-line subtitle.
 * Never recolour or crop the seal. `compact` = seal only; `textClassName` hides every text part (rail mode).
 */
export function BrandMark({ compact = false, textClassName }: { compact?: boolean; textClassName?: string }) {
  const seal = (
    <Image src="/brand/bakom-seal.png" alt={BRAND_ALT} width={48} height={48} className="size-12 shrink-0" priority />
  );
  if (compact) return seal;
  return (
    <span className="flex items-center gap-3">
      {seal}
      <span className={cn("min-w-0", textClassName)}>
        <span className="block font-display text-xs leading-[14px] font-extrabold tracking-[0.18em] text-nav-accent uppercase">
          Bakom RI ·<br />
          Kedeputian I
        </span>
        <span translate="no" className="mt-0.5 block font-display text-[1.625rem] leading-7 font-black tracking-[0.06em] text-nav-fg">
          COMINT
        </span>
        <span className="mt-0.5 block text-xs leading-4 text-nav-fg-muted">
          Communication Intelligence
          <br />
          Command Center
        </span>
      </span>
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
