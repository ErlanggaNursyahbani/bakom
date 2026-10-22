import type { ReactNode } from "react";
import { ShieldAlert } from "lucide-react";
import { cn } from "@/lib/cn";
import { fmtNumber } from "@/lib/format";
import { LEVEL_LABEL, TIER_LABEL, type Level, type Tier } from "@/lib/viral";

export type ChipTone =
  | "neutral"
  | "gold"
  | "positive"
  | "negative"
  | "negative-solid"
  | "brand"
  | "accent"
  | "orange"
  | "blue";

/** Tinted fill + a hairline in the same hue (the old COMINT pill), text in the hue's AA "-fg" shade. */
const tones: Record<ChipTone, string> = {
  neutral: "bg-neutral-soft text-neutral-fg border-line-strong",
  gold: "bg-gold-soft text-gold-fg border-gold/45",
  positive: "bg-positive-soft text-positive-fg border-positive/45",
  negative: "bg-negative-soft text-negative-fg border-negative/50",
  "negative-solid": "bg-negative-strong text-white border-transparent",
  brand: "bg-brand text-on-brand border-transparent",
  accent: "bg-accent-soft text-accent-fg border-accent-line",
  orange: "bg-orange-soft text-orange-fg border-orange/45",
  blue: "bg-blue-soft text-blue-fg border-blue/45",
};

const dots: Record<ChipTone, string> = {
  neutral: "bg-neutral-mark",
  gold: "bg-gold",
  positive: "bg-positive",
  negative: "bg-negative",
  "negative-solid": "bg-white",
  brand: "bg-on-brand",
  accent: "bg-accent",
  orange: "bg-orange",
  blue: "bg-blue",
};

export interface ChipProps {
  tone?: ChipTone;
  /** Small colored dot before the label. */
  dot?: boolean;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
  title?: string;
}

/** Filled status chip. Never use a colored left border for status (see DESIGN.md). */
export function Chip({ tone = "neutral", dot, icon, children, className, title }: ChipProps) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full border px-2.5 font-display text-xs leading-none font-extrabold tracking-[0.02em] whitespace-nowrap",
        "[&_svg]:size-3.5 [&_svg]:shrink-0",
        tones[tone],
        className,
      )}
    >
      {dot && <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", dots[tone])} />}
      {icon}
      {children}
    </span>
  );
}

/**
 * Uppercase, letter-spaced status pill for headers and the top bar: "SIAGA · 22 OKT", "DATA S.D. 09.53 WIB".
 * Always carries a dot, so colour is never the only cue next to the text.
 */
export function StatusChip({ tone = "neutral", children, className, title }: Omit<ChipProps, "dot" | "icon">) {
  return (
    <Chip tone={tone} dot title={title} className={cn("h-7 px-3 tracking-[0.08em] uppercase", className)}>
      {children}
    </Chip>
  );
}

const TIER_TONE: Record<Tier, ChipTone> = { grey: "neutral", gold: "gold", red: "negative" };

/** `VM 66 · Sedang`. Pass the stored tier (from issue_snapshots) — don't recompute in the UI. */
export function TierChip({ tier, vm, className }: { tier: Tier | null; vm?: number | null; className?: string }) {
  if (!tier) return <Chip className={className} title="Belum ada data">VM —</Chip>;
  return (
    <Chip tone={TIER_TONE[tier]} dot className={className}>
      {vm !== undefined && vm !== null && <span className="num">VM {fmtNumber(vm, { digits: 0 })}</span>}
      {vm !== undefined && vm !== null && <span aria-hidden>·</span>}
      {TIER_LABEL[tier]}
    </Chip>
  );
}

const LEVEL_TONE: Record<Level, ChipTone> = { waspada: "gold", siaga: "negative", krisis: "negative-solid" };

export function LevelChip({ level, className }: { level: Level | null; className?: string }) {
  if (!level) return <Chip className={className}>Belum ada data</Chip>;
  return (
    <Chip tone={LEVEL_TONE[level]} icon={<ShieldAlert aria-hidden className="size-3.5" />} className={className}>
      {LEVEL_LABEL[level]}
    </Chip>
  );
}

export type Alignment = "sejalan" | "perlu_diselaraskan" | "menekan" | "netral";

const ALIGNMENT: Record<Alignment, { tone: ChipTone; label: string }> = {
  sejalan: { tone: "positive", label: "Sejalan" },
  perlu_diselaraskan: { tone: "gold", label: "Perlu diselaraskan" },
  menekan: { tone: "negative", label: "Menekan" },
  netral: { tone: "neutral", label: "Netral" },
};

/** `count` prefixes a number ("3 Sejalan"). */
export function AlignmentChip({ alignment, count, className }: { alignment: Alignment; count?: number; className?: string }) {
  const a = ALIGNMENT[alignment];
  return (
    <Chip tone={a.tone} dot className={className}>
      {count !== undefined && <span className="num">{fmtNumber(count)}</span>}
      {a.label}
    </Chip>
  );
}

export type Sentiment = "positif" | "netral" | "negatif";

const SENTIMENT: Record<Sentiment, ChipTone> = { positif: "positive", netral: "neutral", negatif: "negative" };

export function SentimentChip({ sentiment, className }: { sentiment: Sentiment; className?: string }) {
  return (
    <Chip tone={SENTIMENT[sentiment]} dot className={cn("capitalize", className)}>
      {sentiment}
    </Chip>
  );
}

export type BriefStatus = "draft" | "in_review" | "published";

const BRIEF: Record<BriefStatus, { tone: ChipTone; label: string }> = {
  draft: { tone: "neutral", label: "Draf" },
  in_review: { tone: "gold", label: "Ditinjau" },
  published: { tone: "positive", label: "Terbit" },
};

export function BriefStatusChip({ status, className }: { status: BriefStatus; className?: string }) {
  const b = BRIEF[status];
  return (
    <Chip tone={b.tone} dot className={className}>
      {b.label}
    </Chip>
  );
}
