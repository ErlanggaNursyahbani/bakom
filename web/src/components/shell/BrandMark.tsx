import Image from "next/image";

export const BRAND_ALT = "Badan Komunikasi Pemerintah Republik Indonesia";

/** Official seal + product name. Never recolour or crop the seal (CLAUDE.md, Brand assets). */
export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-3">
      <Image src="/brand/bakom-seal.png" alt={BRAND_ALT} width={48} height={48} className="size-12 shrink-0" priority />
      {!compact && (
        <span className="min-w-0">
          <span className="block text-xs font-bold uppercase leading-tight tracking-[0.16em] text-gold-fg">
            Bakom RI · Kedeputian I
          </span>
          <span className="block text-2xl font-black leading-none tracking-wide text-fg">COMINT</span>
          <span className="mt-0.5 block text-xs leading-snug text-fg-muted">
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
      className="rounded-[var(--radius-sm)] bg-white"
    />
  );
}
