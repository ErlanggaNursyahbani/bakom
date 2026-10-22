import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type BlufTone = "default" | "accent" | "gold" | "orange" | "negative" | "positive";

const VALUE_TONE: Record<BlufTone, string> = {
  default: "text-fg",
  accent: "text-accent-fg",
  gold: "text-gold-fg",
  orange: "text-orange-fg",
  negative: "text-negative-fg",
  positive: "text-positive-fg",
};

export interface BlufCardProps {
  /** Dateline / scope above the headline ("Senin, 19 Okt 2026 · data s.d. 08.00 WIB"). */
  eyebrow?: ReactNode;
  /** Chips next to the eyebrow. */
  chips?: ReactNode;
  /** The conclusion. It is the page's h1 by default (`headingLevel={2}` when the page has its own h1). */
  title: ReactNode;
  headingLevel?: 1 | 2;
  /** Two or three sentences behind the conclusion. */
  children?: ReactNode;
  /** Right column: small label, big mono value, optional chip under it ("STATUS NASIONAL · SIAGA · L2"). */
  status?: { label: string; value: ReactNode; tone?: BlufTone; chip?: ReactNode };
  /** Mono provenance line under the body. */
  meta?: ReactNode;
  className?: string;
}

/**
 * Bottom-line-up-front card (old COMINT `.bluf`): eyebrow, conclusion, short body, and the status number on the
 * right. Teal-tinted surface with a soft glow, never a side rail.
 */
export function BlufCard({ eyebrow, chips, title, headingLevel = 1, children, status, meta, className }: BlufCardProps) {
  const H = headingLevel === 1 ? "h1" : "h2";
  return (
    <section
      className={cn(
        "grid min-w-0 grid-cols-1 gap-5 rounded-[var(--radius-lg)] border border-accent-line bg-surface-2 p-4 shadow-[var(--glow)] md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-8 md:px-6 md:py-5",
        "bg-[linear-gradient(110deg,var(--accent-soft),transparent_50%,color-mix(in_srgb,var(--negative-soft)_60%,transparent))]",
        className,
      )}
    >
      <div className="min-w-0">
        {(eyebrow || chips) && (
          <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2">
            {eyebrow && <p className="eyebrow">{eyebrow}</p>}
            {chips}
          </div>
        )}
        <H className="font-display text-lg leading-7 font-black text-balance text-fg md:text-xl md:leading-8">{title}</H>
        {children && <div className="mt-2 max-w-[80ch] text-base leading-relaxed text-pretty text-fg-muted">{children}</div>}
        {meta && <p className="meta mt-3">{meta}</p>}
      </div>
      {status && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-4 md:flex-col md:items-center md:gap-1.5 md:border-t-0 md:border-l md:pt-0 md:pl-8 md:text-center">
          <p className="label-caps">{status.label}</p>
          <p className={cn("num text-3xl leading-none font-extrabold tracking-[0.02em] uppercase", VALUE_TONE[status.tone ?? "default"])}>
            {status.value}
          </p>
          {status.chip}
        </div>
      )}
    </section>
  );
}
