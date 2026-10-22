import Image from "next/image";
import { cn } from "@/lib/cn";

export const BRAND_ALT = "Badan Komunikasi Pemerintah Republik Indonesia";

/**
 * Sidebar brand block (CLAUDE.md, docs/reference/sidebar-brand.png): the eyebrow on its own full-width line,
 * then the seal centred against COMINT + subtitle, on the navy nav surface.
 * Never recolour or crop the seal. `compact` = seal only; `textClassName` hides every text part (rail mode).
 */
export function BrandMark({ compact = false, textClassName }: { compact?: boolean; textClassName?: string }) {
  const seal = (
    <Image src="/brand/bakom-seal.png" alt={BRAND_ALT} width={48} height={48} className="size-12 shrink-0" priority />
  );
  if (compact) return seal;
  return (
    <span className="flex flex-col gap-3">
      <span
        className={cn(
          "block text-xs leading-4 font-bold tracking-[0.1em] whitespace-nowrap text-nav-accent uppercase",
          textClassName,
        )}
      >
        {"Bakom RI · Kedeputian I"}
      </span>
      <span className="inline-flex items-center gap-3">
        {seal}
        <span className={cn("min-w-0", textClassName)}>
          <span translate="no" className="block text-[1.625rem] leading-7 font-black tracking-[0.04em] text-nav-fg">
            COMINT
          </span>
          <span className="mt-0.5 block text-xs leading-4 text-nav-fg-muted">
            Communication Intelligence
            <br />
            Command Center
          </span>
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
