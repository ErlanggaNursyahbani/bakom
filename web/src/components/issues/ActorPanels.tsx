import Link from "next/link";
import { Chip, EmptyState, LevelChip, SectionPanel, Table, type ChipTone, type Column } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtDate, fmtNumber } from "@/lib/format";
import { TIER_LABEL, type Tier } from "@/lib/viral";
import { statementClusterLabel } from "@/components/people/model";
import {
  STANCES,
  STANCE_LABEL,
  STANCE_SHORT,
  countStances,
  filterActors,
  type Actor,
  type ActorFilters,
  type ClusterStance,
  type Stance,
} from "./actors";
import { KIND_LABEL, hrefWith, type IssueRow, type QueryState } from "./model";

const STANCE_TONE: Record<Stance, ChipTone> = { kontra: "negative", netral: "gold", pro: "positive" };
const STANCE_SURFACE: Record<Stance, string> = {
  kontra: "bg-negative-soft",
  netral: "bg-gold-soft",
  pro: "bg-positive-soft",
};
const STANCE_DOT: Record<Stance, string> = { kontra: "bg-negative", netral: "bg-gold", pro: "bg-positive" };
const STANCE_TEXT: Record<Stance, string> = { kontra: "text-negative-fg", netral: "text-gold-fg", pro: "text-positive-fg" };
/** Actors listed per stance column; the full table below holds the rest. */
const COLUMN_LIMIT = 8;

function StanceChip({ stance }: { stance: Stance }) {
  return (
    <Chip tone={STANCE_TONE[stance]} dot>
      {STANCE_LABEL[stance]}
    </Chip>
  );
}

function ActorName({ a }: { a: Actor }) {
  return a.officialSlug ? (
    <Link
      href={`/kl/${a.officialSlug}`}
      className="font-semibold text-fg underline decoration-line-strong underline-offset-2 transition-colors duration-[var(--dur-fast)] hover:decoration-current"
    >
      {a.name}
    </Link>
  ) : (
    <span className="font-semibold text-fg">{a.name}</span>
  );
}

function role(a: Actor): string {
  return [a.position, a.institution].filter(Boolean).join(" · ") || "Jabatan tidak tercatat";
}

/** "3 pernyataan · 2 pro · 1 netral". */
function mix(a: Actor): string {
  const parts = STANCES.filter((s) => a.counts[s] > 0).map((s) => `${fmtNumber(a.counts[s])} ${STANCE_SHORT[s].toLowerCase()}`);
  return `${fmtNumber(a.total)} pernyataan${a.total > 1 ? ` · ${parts.join(" · ")}` : ""}`;
}

function FilterLinks({
  label,
  options,
  current,
  param,
  sp,
}: {
  label: string;
  options: { value: string | null; label: string; n: number }[];
  current: string | null;
  param: string;
  sp: QueryState;
}) {
  return (
    <div role="group" aria-label={label} className="flex min-w-0 items-center gap-3">
      <span className="w-14 shrink-0 text-sm font-semibold text-fg-muted lg:w-auto">{label}</span>
      <ul className="-my-1 flex gap-1.5 overflow-x-auto py-1">
        {options.map((o) => {
          const on = current === o.value;
          return (
            <li key={o.value ?? "semua"}>
              <Link
                href={hrefWith("/isu", sp, { [param]: o.value })}
                scroll={false}
                aria-current={on ? "true" : undefined}
                className={cn(
                  "inline-flex h-10 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold whitespace-nowrap md:h-8",
                  "transition-colors duration-[var(--dur-fast)]",
                  on ? "border-brand bg-brand text-on-brand" : "border-line bg-surface text-fg-muted hover:border-accent-line hover:bg-accent-soft hover:text-fg",
                )}
              >
                {o.label}
                <span className={cn("num text-xs", on ? "text-on-brand" : "text-fg-subtle")}>{fmtNumber(o.n)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function StanceColumn({ stance, actors, filtered }: { stance: Stance; actors: Actor[]; filtered: boolean }) {
  const shown = actors.slice(0, COLUMN_LIMIT);
  const id = `stance-${stance}`;
  return (
    <section aria-labelledby={id} className={cn("min-w-0 rounded-[var(--radius-lg)] border border-line p-3 md:p-4", STANCE_SURFACE[stance])}>
      <header className="mb-3 flex items-baseline justify-between gap-3">
        <h3 id={id} className={cn("flex items-center gap-2 font-display text-base font-black", STANCE_TEXT[stance])}>
          <span aria-hidden className={cn("size-2 rounded-full", STANCE_DOT[stance])} />
          {STANCE_LABEL[stance]}
        </h3>
        <span className="num text-lg font-bold text-fg">{fmtNumber(actors.length)}</span>
      </header>
      {shown.length === 0 ? (
        <p className="text-sm text-fg-muted">{filtered ? "Tidak ada aktor yang cocok dengan filter." : "Tidak ada aktor di kelompok ini."}</p>
      ) : (
        <ul className="divide-y divide-line">
          {shown.map((a) => (
            <li key={a.key} className="py-2.5 first:pt-0">
              <p className="flex items-start justify-between gap-2 text-sm">
                <ActorName a={a} />
                {a.triggers > 0 && <Chip tone="orange">Pemicu</Chip>}
              </p>
              <p className="mt-0.5 line-clamp-2 text-xs text-fg-subtle">{role(a)}</p>
              <p className="num mt-1 text-xs text-fg-muted">{mix(a)}</p>
            </li>
          ))}
        </ul>
      )}
      {actors.length > shown.length && (
        <p className="mt-3 text-xs text-fg-muted">+{fmtNumber(actors.length - shown.length)} aktor lain di tabel lengkap.</p>
      )}
    </section>
  );
}

/** "Klasifikasi aktor · PRO vs KONTRA pemerintah": filters, three stance columns, then the full filtered table. */
export function ActorClassification({
  actors,
  filters,
  sp,
  sort,
}: {
  actors: Actor[];
  filters: ActorFilters;
  sp: QueryState;
  sort: string | null;
}) {
  const byCluster = filterActors(actors, { stance: null, cluster: filters.cluster });
  const shown = filterActors(actors, filters);
  const counts = countStances(byCluster);
  const clusters = [...new Set(actors.flatMap((a) => a.clusters))].sort((a, b) =>
    statementClusterLabel(a).localeCompare(statementClusterLabel(b), "id"),
  );
  const columns: Column<Actor>[] = [
    {
      key: "aktor",
      header: "Aktor",
      render: (a) => (
        <span className="flex min-w-0 flex-col">
          <ActorName a={a} />
          <span className="text-xs text-fg-subtle">{role(a)}</span>
        </span>
      ),
      sortValue: (a) => a.name,
    },
    { key: "sikap", header: "Sikap", render: (a) => <StanceChip stance={a.stance} />, sortValue: (a) => STANCES.indexOf(a.stance) },
    {
      key: "pernyataan",
      header: "Pernyataan",
      align: "right",
      render: (a) => (
        <span className="num inline-flex gap-2">
          <span className="text-negative-fg" title="Menekan">{fmtNumber(a.counts.kontra)}</span>
          <span className="text-gold-fg" title="Perlu diselaraskan atau netral">{fmtNumber(a.counts.netral)}</span>
          <span className="text-positive-fg" title="Sejalan">{fmtNumber(a.counts.pro)}</span>
          <span className="text-fg-subtle">/ {fmtNumber(a.total)}</span>
        </span>
      ),
      sortValue: (a) => a.total,
    },
    {
      key: "topik",
      header: "Topik",
      className: "hidden lg:table-cell",
      render: (a) => <span className="text-sm text-fg-muted">{a.clusters.map(statementClusterLabel).join(" · ") || "—"}</span>,
    },
    {
      key: "terakhir",
      header: "Terakhir",
      align: "right",
      className: "hidden md:table-cell",
      render: (a) => <span className="num text-sm text-fg-muted">{fmtDate(a.latestDate, "d MMM")}</span>,
      sortValue: (a) => a.latestDate,
    },
  ];

  return (
    <div className="space-y-4">
      <nav aria-label="Filter aktor" className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-8">
        <FilterLinks
          label="Sikap"
          param="sikap"
          current={filters.stance}
          sp={sp}
          options={[
            { value: null, label: "Semua", n: byCluster.length },
            ...STANCES.map((s) => ({ value: s, label: STANCE_SHORT[s], n: counts[s] })),
          ]}
        />
        {clusters.length > 1 && (
          <FilterLinks
            label="Topik"
            param="topik"
            current={filters.cluster}
            sp={sp}
            options={[
              { value: null, label: "Semua", n: actors.length },
              ...clusters.map((c) => ({ value: c, label: statementClusterLabel(c), n: actors.filter((a) => a.clusters.includes(c)).length })),
            ]}
          />
        )}
      </nav>

      <div className={cn("grid gap-3", filters.stance === null && "lg:grid-cols-3")}>
        {(filters.stance ? [filters.stance] : STANCES).map((s) => (
          <StanceColumn key={s} stance={s} actors={byCluster.filter((a) => a.stance === s)} filtered={filters.cluster !== null} />
        ))}
      </div>

      <div>
        <h3 className="label-caps mb-2">Tabel lengkap (hasil filter) · {fmtNumber(shown.length)} aktor</h3>
        <Table
          caption="Semua aktor hasil filter dengan sikap dan jumlah pernyataan"
          columns={columns}
          rows={shown}
          rowKey={(a) => a.key}
          sort={sort}
          sortParam="urut"
          maxHeightClass="max-h-[640px]"
          dense
          empty={<EmptyState description="Tidak ada aktor yang cocok. Ubah filter sikap atau topik." />}
        />
        <p className="meta mt-2">Angka pernyataan: kontra · netral/campuran · pro / total</p>
      </div>
    </div>
  );
}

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

