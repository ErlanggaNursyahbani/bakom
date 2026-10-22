import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Chip, LevelChip, Sparkline, VmMeter } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtNumber } from "@/lib/format";
import type { ViralConfig } from "@/lib/viral";
import { StackedBar } from "./StackedBar";
import { proKontraSplit, verdictSentiment, type ProgramRow } from "./model";

const VERDICT_TONE = {
  positif: "positive",
  netral: "neutral",
  negatif: "negative",
} as const;

/**
 * Program summary card (layer 1). The whole card links to /program/[key].
 * `trend`: VM of the program's linked issue over the last editions (oldest first) for the sparkline.
 */
export function ProgramCard({
  p,
  href,
  cfg,
  featured,
  trend,
}: {
  p: ProgramRow;
  href: string;
  cfg: ViralConfig;
  featured?: boolean;
  trend?: (number | null)[];
}) {
  const known = (trend ?? []).filter((v): v is number => v !== null);
  const split = proKontraSplit(p.socialPro, p.socialKontra);
  const verdict = verdictSentiment(p.newsVerdict);
  return (
    <Link
      href={href}
      className={cn(
        "group flex h-full flex-col gap-4 rounded-[var(--radius-md)] border border-line bg-surface p-4 shadow-1 md:p-5",
        "transition-[background-color,border-color,transform] duration-[var(--dur-fast)] hover:border-line-strong hover:bg-sunken/40 active:translate-y-px",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className={cn("font-bold text-balance text-fg", featured ? "text-lg" : "text-md")}>{p.name}</h3>
        <ArrowUpRight
          aria-hidden
          className="size-4 shrink-0 text-fg-subtle transition-transform duration-[var(--dur-fast)] group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
        />
      </div>
      {p.level && (
        <div className="flex flex-wrap gap-2">
          <LevelChip level={p.level} />
        </div>
      )}
      <div className="flex items-center gap-3">
        <VmMeter vm={p.vm} cfg={cfg} className="flex-1" />
        {known.length >= 2 && (
          <Sparkline
            values={trend!}
            domain={[0, 100]}
            width={64}
            height={22}
            className="shrink-0 text-fg-muted"
            label={`VM isu terkait ${fmtNumber(known.length)} edisi terakhir: ${fmtNumber(known[0], { digits: 0 })} ke ${fmtNumber(known[known.length - 1], { digits: 0 })}`}
          />
        )}
      </div>
      <div className="mt-auto space-y-3">
        {split ? (
          <StackedBar
            label="Media sosial"
            segments={[
              {
                key: "pro",
                label: "Pro",
                value: split.pro,
                color: "var(--positive)",
              },
              {
                key: "kontra",
                label: "Kontra",
                value: split.kontra,
                color: "var(--negative)",
              },
            ]}
          />
        ) : (
          <p className="text-sm text-fg-subtle">Media sosial: {p.socialNote ?? "belum ada data"}</p>
        )}
        <p className="flex flex-wrap items-center gap-2 text-sm text-fg-muted">
          Berita
          {p.newsVerdict ? (
            <Chip tone={verdict ? VERDICT_TONE[verdict] : "neutral"}>{p.newsVerdict}</Chip>
          ) : (
            <span className="text-fg-subtle">belum ada data</span>
          )}
        </p>
      </div>
    </Link>
  );
}
