import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, FileText, Minus } from "lucide-react";
import { Chip, LevelChip, TierChip } from "@/components/ui";
import { cn } from "@/lib/cn";
import { DASH, NO_DATA, fmtNumber, fmtPercent, fmtSigned } from "@/lib/format";
import { TIER_LABEL, type Tier } from "@/lib/viral";
import { KIND_LABEL, explainChange, explainDrivers, issueAria, safeUrl, type IssueDrivers, type IssueRow } from "./model";

/** Tier → mark colour for charts (semantic, matches the tier chips). */
export const TIER_COLOR: Record<Tier, string> = {
  red: "var(--negative)",
  gold: "var(--chart-2)",
  grey: "var(--neutral-mark)",
};

/** VM Δ with direction icon. Neutral ink: a rising VM is not good or bad by itself. */
export function Delta({ value, className }: { value: number | null; className?: string }) {
  if (value === null) {
    return (
      <span title={NO_DATA} className={cn("num text-fg-subtle", className)}>
        {DASH}
      </span>
    );
  }
  const Icon = value > 0 ? ArrowUpRight : value < 0 ? ArrowDownRight : Minus;
  return (
    <span className={cn("num inline-flex items-center gap-0.5 font-semibold text-fg-muted", className)}>
      <Icon aria-hidden className="size-3.5" />
      {fmtSigned(value)}
    </span>
  );
}

/** "—" with a "Belum ada data" hint for missing percentages. */
export function Pct({ value, className }: { value: number | null; className?: string }) {
  return (
    <span className={cn("num", value === null && "text-fg-subtle", className)} title={value === null ? NO_DATA : undefined}>
      {fmtPercent(value, { digits: value !== null && Number.isInteger(value) ? 0 : 1 })}
    </span>
  );
}

/** Label + kind, the first cell of issue tables. */
export function IssueName({ row }: { row: IssueRow }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="font-semibold text-fg">{row.label}</span>
      <span className="text-xs text-fg-subtle">{KIND_LABEL[row.kind]}</span>
    </span>
  );
}

/** Mobile (< md) version of an issue table: stacked rows, whole row is the link. */
export function IssueStackList({
  rows,
  hrefFor,
  label,
  className,
}: {
  rows: IssueRow[];
  hrefFor: (r: IssueRow) => string;
  label: string;
  className?: string;
}) {
  return (
    <ul aria-label={label} className={cn("divide-y divide-line rounded-[var(--radius-md)] border border-line bg-surface", className)}>
      {rows.map((r) => (
        <li key={r.key}>
          <Link
            href={hrefFor(r)}
            scroll={false}
            aria-label={issueAria(r)}
            className="flex flex-col gap-2 px-4 py-3 transition-colors duration-[var(--dur-fast)] hover:bg-sunken/60"
          >
            <span className="flex items-start justify-between gap-3">
              <IssueName row={r} />
              <TierChip tier={r.tier} vm={r.vm} />
            </span>
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-fg-muted">
              {r.level && <LevelChip level={r.level} />}
              {r.kontraPct !== null && (
                <span>
                  Kontra <Pct value={r.kontraPct} />
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                Δ <Delta value={r.delta} />
              </span>
            </span>
            {r.trigger && <span className="line-clamp-2 text-sm text-fg-muted">{r.trigger}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** "Kenapa berubah": VM movement, the printed trigger, then what the coverage itself shows (pipeline). */
export function ChangeNote({ row, drivers, className }: { row: IssueRow; drivers?: IssueDrivers; className?: string }) {
  const c = explainChange(row);
  const d = drivers ? explainDrivers(drivers) : null;
  return (
    <div className={cn("space-y-2 text-base", className)}>
      <p className="text-fg">{c.movement}</p>
      {c.trigger ? (
        <p className="text-fg-muted">
          <span className="font-semibold text-fg">Pemicu: </span>
          {c.trigger}
        </p>
      ) : (
        !d && <p className="text-sm text-fg-subtle">Pemicu tidak dicatat di edisi ini.</p>
      )}
      {d && (
        <>
          <p className="text-fg-muted">{d.volume}</p>
          {d.outlets && <p className="text-fg-muted">{d.outlets}</p>}
        </>
      )}
      {drivers && drivers.headlines.length > 0 && (
        <div className="pt-2">
          <p className="meta mb-2">Judul yang paling banyak dimuat</p>
          <ul className="space-y-2">
            {drivers.headlines.map((h) => {
              const href = safeUrl(h.url);
              return (
                <li key={h.title} className="text-sm">
                  {href ? (
                    <a href={href} target="_blank" rel="noopener noreferrer" className="font-semibold text-fg underline-offset-2 hover:underline">
                      {h.title}
                    </a>
                  ) : (
                    <span className="font-semibold text-fg">{h.title}</span>
                  )}
                  <span className="text-fg-subtle">
                    {" "}
                    · {h.outlet ?? "—"}
                    {h.outlets > 1 && ` + ${fmtNumber(h.outlets - 1)} media lain`}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Four numbers of one issue, compact (drawer). The page uses the KPI row instead. */
export function IssueNumbers({ row }: { row: IssueRow }) {
  const items = [
    {
      label: "Viral Meter",
      value: <span className="num">{fmtNumber(row.vm, { digits: 1 })}</span>,
      extra: row.tier ? TIER_LABEL[row.tier] : null,
    },
    { label: "Δ vs edisi lalu", value: <Delta value={row.delta} />, extra: null },
    { label: "Kontra", value: <Pct value={row.kontraPct} />, extra: row.proPct !== null ? `pro ${fmtPercent(row.proPct, { digits: 0 })}` : null },
    { label: "Porsi daring / medsos", value: <span><Pct value={row.onlineShare} /> / <Pct value={row.socialShare} /></span>, extra: null },
  ];
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-md)] border border-line bg-line">
      {items.map((it) => (
        <div key={it.label} className="bg-surface px-3 py-2.5">
          <dt className="text-xs font-semibold text-fg-muted">{it.label}</dt>
          <dd className="mt-1 text-lg font-bold text-fg">
            {it.value}
            {it.extra && <span className="ml-2 text-xs font-semibold text-fg-subtle">{it.extra}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Layer-3 provenance: "Daily_Brief.pdf hlm. 5". */
export function SourceList({ sources, className }: { sources: string[]; className?: string }) {
  if (sources.length === 0) return <p className={cn("text-sm text-fg-subtle", className)}>Sumber belum dicatat.</p>;
  return (
    <ul className={cn("flex flex-wrap gap-2", className)}>
      {sources.map((s) => (
        <li key={s}>
          <Chip icon={<FileText aria-hidden className="size-3.5" />}>{s}</Chip>
        </li>
      ))}
    </ul>
  );
}
