import Link from "next/link";
import { EmptyState, LevelChip, SectionPanel } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtNumber } from "@/lib/format";
import { TIER_LABEL, type Tier } from "@/lib/viral";
import { STANCES, STANCE_SHORT, type ClusterStance, type Stance } from "./actors";
import { KIND_LABEL, type IssueRow } from "./model";

const STANCE_DOT: Record<Stance, string> = { kontra: "bg-negative", netral: "bg-gold", pro: "bg-positive" };

const RISKS: Tier[] = ["red", "gold", "grey"];
const RISK_CELL: Record<Tier, string> = {
  red: "bg-negative-soft text-negative-fg",
  gold: "bg-gold-soft text-gold-fg",
  grey: "bg-neutral-soft text-neutral-fg",
};

/** Topik × risiko: each issue of the edition placed in its VM tier column, with its level. */
export function TopicRiskTable({ rows }: { rows: IssueRow[] }) {
  const totals = Object.fromEntries(RISKS.map((t) => [t, rows.filter((r) => r.tier === t).length])) as Record<Tier, number>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[34rem] text-sm">
        <caption className="sr-only">Klasifikasi topik menurut risiko (tier Viral Meter) dan level</caption>
        <thead>
          <tr className="border-b border-line-strong text-left">
            <th scope="col" className="label-caps py-2 pr-3">Topik</th>
            {RISKS.map((t) => (
              <th key={t} scope="col" className="label-caps px-2 py-2 text-center">{TIER_LABEL[t]}</th>
            ))}
            <th scope="col" className="label-caps py-2 pl-3">Level</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-b border-line last:border-b-0">
              <th scope="row" className="py-2 pr-3 text-left font-normal">
                <Link href={`/isu/${r.key}`} className="font-semibold text-fg underline-offset-2 hover:underline">
                  {r.label}
                </Link>
                <span className="block text-xs text-fg-subtle">{KIND_LABEL[r.kind]}</span>
              </th>
              {RISKS.map((t) => (
                <td key={t} className="px-2 py-2 text-center">
                  {r.tier === t ? (
                    <span className={cn("num inline-flex min-w-12 justify-center rounded-[var(--radius-sm)] px-2 py-1 font-bold", RISK_CELL[t])}>
                      {fmtNumber(r.vm, { digits: 0 })}
                    </span>
                  ) : (
                    <span aria-hidden className="text-fg-subtle">·</span>
                  )}
                </td>
              ))}
              <td className="py-2 pl-3">{r.level ? <LevelChip level={r.level} /> : <span className="text-fg-subtle" title="Belum ada data">—</span>}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-line-strong">
            <th scope="row" className="label-caps py-2 pr-3 text-left">Jumlah isu</th>
            {RISKS.map((t) => (
              <td key={t} className="num px-2 py-2 text-center font-bold text-fg">{fmtNumber(totals[t])}</td>
            ))}
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** Komposisi sikap per topik register: one stacked bar of statements per cluster. */
export function ClusterStanceBars({ items }: { items: ClusterStance[] }) {
  return (
    <ul className="space-y-4">
      {items.map((c) => (
        <li key={c.cluster}>
          <p className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
            <span className="font-semibold text-fg">{c.label}</span>
            <span className="num shrink-0 text-xs whitespace-nowrap text-fg-muted">
              {STANCES.map((s) => `${fmtNumber(c.counts[s])} ${STANCE_SHORT[s].toLowerCase()}`).join(" · ")}
            </span>
          </p>
          <div
            role="img"
            aria-label={`${c.label}: ${STANCES.map((s) => `${c.counts[s]} ${STANCE_SHORT[s].toLowerCase()}`).join(", ")} dari ${c.total} pernyataan`}
            className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-sunken"
          >
            {STANCES.filter((s) => c.counts[s] > 0).map((s) => (
              <span key={s} className={STANCE_DOT[s]} style={{ width: `${(c.counts[s] / c.total) * 100}%` }} />
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Topik × risiko step: issue tiers left, register stance per topic right. */
export function TopicRiskStep({ rows, clusters, registerMeta }: { rows: IssueRow[]; clusters: ClusterStance[]; registerMeta: string | null }) {
  const legend = (
    <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-fg-muted">
      {STANCES.map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span aria-hidden className={cn("size-2 rounded-full", STANCE_DOT[s])} />
          {STANCE_SHORT[s]}
        </span>
      ))}
    </span>
  );
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <SectionPanel
        title="Klasifikasi topik × risiko"
        description="Risiko = tier Viral Meter isu di edisi ini; angka di sel adalah VM."
        headingLevel={3}
      >
        <TopicRiskTable rows={rows} />
      </SectionPanel>
      <SectionPanel
        title="Komposisi sikap per topik"
        description="Jumlah pernyataan per klaster register: kontra, netral/campuran, pro."
        meta={registerMeta}
        actions={clusters.length > 0 ? legend : undefined}
        headingLevel={3}
      >
        {clusters.length > 0 ? (
          <ClusterStanceBars items={clusters} />
        ) : (
          <EmptyState className="py-6" description="Belum ada register pernyataan untuk edisi ini atau sebelumnya." />
        )}
      </SectionPanel>
    </div>
  );
}

