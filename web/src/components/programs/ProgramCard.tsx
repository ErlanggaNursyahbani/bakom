import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Chip, LevelChip, Sparkline, VmMeter } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtNumber, fmtSigned } from "@/lib/format";
import { tierOf, type Tier, type ViralConfig } from "@/lib/viral";
import { StackedBar } from "./StackedBar";
import { parseNewsSentiment, proKontraSplit, verdictSentiment, type ProgramRow } from "./model";

const VERDICT_TONE = {
  positif: "positive",
  netral: "neutral",
  negatif: "negative",
} as const;

/** VM numeral colour by tier, like the meter (Rendah plain, Sedang gold, Tinggi red). */
export const TIER_TEXT: Record<Tier, string> = { grey: "text-fg", gold: "text-gold-fg", red: "text-negative-fg" };

/**
 * Program card (old COMINT program tile): name, big mono VM coloured by tier, level + news chips, the VM bar
 * meter with the linked issue's trend, then the social pro/kontra split. Siaga/Krisis cards get a red tint and
 * glow (never a side rail). The whole card links to /program/[key].
 * `trend`: VM of the program's linked issue over the last editions (oldest first) for the sparkline.
 */
export function ProgramCard({
  p,
  href,
  cfg,
  trend,
}: {
  p: ProgramRow;
  href: string;
  cfg: ViralConfig;
  trend?: (number | null)[];
}) {
  const known = (trend ?? []).filter((v): v is number => v !== null);
  const split = proKontraSplit(p.socialPro, p.socialKontra);
  const verdict = verdictSentiment(p.newsVerdict);
  const newsScore = parseNewsSentiment(p.newsSentiment)?.score ?? null;
  const tier = tierOf(p.vm, cfg);
  const urgent = p.level === "siaga" || p.level === "krisis";
  return (
    <Link
      href={href}
      className={cn(
        "group flex h-full flex-col gap-3 rounded-[var(--radius-lg)] border p-4 shadow-1 md:p-5",
        "transition-[border-color,box-shadow,transform] duration-[var(--dur-fast)] hover:border-accent-line hover:shadow-[var(--glow)] active:translate-y-px",
        urgent
          ? "border-negative/35 bg-surface bg-[linear-gradient(160deg,var(--negative-soft),transparent_65%)]"
          : "bg-panel border-line",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-display text-sm font-extrabold text-balance text-fg-muted">{p.name}</h3>
        <ArrowUpRight
          aria-hidden
          className="size-4 shrink-0 text-fg-subtle transition-transform duration-[var(--dur-fast)] group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
        />
      </div>

      <p className="flex items-baseline gap-1.5">
        <span className={cn("num text-3xl leading-none font-bold tracking-[-0.03em]", tier ? TIER_TEXT[tier] : "text-fg-subtle")}>
          {p.vm === null ? "—" : fmtNumber(p.vm, { digits: 1 })}
        </span>
        <span className="num text-sm text-fg-subtle">VM</span>
      </p>

      <div className="flex flex-wrap items-center gap-2">
        {p.level && <LevelChip level={p.level} />}
        {newsScore !== null ? (
          <Chip tone={newsScore > 5 ? "positive" : newsScore < -5 ? "negative" : "neutral"} title="Score Narasi berita">
            berita <span className="num">{fmtSigned(newsScore, { digits: 0 })}</span>
          </Chip>
        ) : (
          p.newsVerdict && (
            <Chip tone={verdict ? VERDICT_TONE[verdict] : "neutral"} title="Nada berita">
              berita {p.newsVerdict.replace(/^cenderung\s+/i, "")}
            </Chip>
          )
        )}
      </div>

      <div className="flex items-center gap-3">
        {p.vm === null ? (
          <span className="flex-1 text-sm text-fg-subtle">VM program belum ada</span>
        ) : (
          <VmMeter vm={p.vm} cfg={cfg} showValue={false} className="flex-1" />
        )}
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

      <div className="mt-auto border-t border-line pt-3">
        {split ? (
          <StackedBar
            label="Media sosial"
            segments={[
              { key: "pro", label: "Pro", value: split.pro, color: "var(--positive)" },
              { key: "kontra", label: "Kontra", value: split.kontra, color: "var(--negative)" },
            ]}
          />
        ) : (
          <p className="text-sm text-fg-subtle">Media sosial: {p.socialNote ?? "belum terukur"}</p>
        )}
      </div>
    </Link>
  );
}
