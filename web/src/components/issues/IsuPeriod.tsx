import Link from "next/link";
import { EmptyState, PageHeader, Table, TierChip, type Column } from "@/components/ui";
import { fmtDate, fmtNumber } from "@/lib/format";
import { first } from "@/lib/page";
import { issueSeries, type IssueSeries, type PageRange } from "@/lib/queries/range";
import { fmtCoverage, rangeDays, rangeLabel } from "@/lib/range";
import { FilterBar } from "./FilterBar";
import { GapSparkline } from "./GapSparkline";
import { filterIssues, hrefWith, parseIssueFilters, type FilterFields, type QueryState } from "./model";
import { Delta } from "./parts";
import { periodIssueHref, periodMovesTakeaway, vmByDay } from "./period";

/** A period row: the series plus what the filters read (latest level/tier; kind is not in the series). */
type PeriodRow = IssueSeries & FilterFields;

const num = (v: number | null) => <span className="num">{fmtNumber(v, { digits: 1 })}</span>;

/** /isu in range mode: one row per issue with period aggregates. Callers ran requireUser(). */
export async function IsuPeriod({ page, sp, question }: { page: PageRange; sp: QueryState; question: string }) {
  const vm = await issueSeries(page.span);
  const days = rangeDays(page.span);
  const rows: PeriodRow[] = vm.issues.map((s) => ({ ...s, level: s.latest.level, tier: s.latest.tier, kind: null }));
  const filters = parseIssueFilters(sp);
  const shown = filterIssues(rows, filters);
  const href = (r: PeriodRow) => periodIssueHref(r.key, sp);
  const trend = (r: PeriodRow) => (
    <GapSparkline
      values={vmByDay(r.points, days)}
      label={`Tren Viral Meter ${r.label}: ${r.points.length} dari ${days.length} hari ada data`}
    />
  );

  const columns: Column<PeriodRow>[] = [
    { key: "isu", header: "Isu", render: (r) => <span className="font-semibold text-fg">{r.label}</span>, sortValue: (r) => r.label },
    {
      key: "vm",
      header: "VM terbaru",
      render: (r) => (
        <span className="flex flex-col items-start gap-1">
          <TierChip tier={r.latest.tier} vm={r.latest.vm} />
          {r.latest.date !== page.span.to && <span className="meta">per {fmtDate(r.latest.date, "d MMM")}</span>}
        </span>
      ),
      sortValue: (r) => r.latest.vm,
    },
    { key: "avg", header: "Rata-rata", align: "right", render: (r) => num(r.avgVm), sortValue: (r) => r.avgVm },
    {
      key: "peak",
      header: "Puncak",
      align: "right",
      render: (r) =>
        r.peak ? (
          <span className="flex flex-col items-end">
            {num(r.peak.vm)}
            <span className="text-xs text-fg-subtle">{fmtDate(r.peak.date, "d MMM")}</span>
          </span>
        ) : (
          num(null)
        ),
      sortValue: (r) => r.peak?.vm ?? null,
    },
    { key: "tren", header: "Tren", className: "hidden lg:table-cell", render: trend },
    {
      key: "tinggi",
      header: "Hari di Tinggi",
      align: "right",
      render: (r) => (
        <span className="num" title={`${r.daysTinggi} dari ${r.points.length} hari ber-data`}>
          {fmtNumber(r.daysTinggi)}
          <span className="text-fg-subtle">/{fmtNumber(r.points.length)}</span>
        </span>
      ),
      sortValue: (r) => r.daysTinggi,
    },
    { key: "delta", header: "Δ periode", align: "right", render: (r) => <Delta value={r.delta} />, sortValue: (r) => r.delta },
  ];

  return (
    <>
      <PageHeader
        eyebrow={`${question.replace("?", "")} · ${rangeLabel(page.state)}`}
        title={periodMovesTakeaway(vm.issues, days.length)}
        description="Diurutkan menurut rata-rata Viral Meter periode. Δ = VM hari terakhir − hari pertama yang ada datanya."
        meta={fmtCoverage(page.coverage)}
      />

      {rows.length === 0 ? (
        <EmptyState description="Belum ada snapshot Viral Meter di periode ini. Pilih periode lain di bilah atas." />
      ) : (
        <div className="space-y-5">
          <FilterBar rows={rows} filters={filters} query={sp} />
          <p className="text-sm text-fg-muted" aria-live="polite">
            Menampilkan <span className="num font-semibold text-fg">{fmtNumber(shown.length)}</span> dari{" "}
            <span className="num">{fmtNumber(rows.length)}</span> isu · tier dan level menurut hari terakhir
          </p>
          {shown.length === 0 ? (
            <EmptyState
              title="Tidak ada isu yang cocok"
              description="Ubah atau hapus filter untuk melihat isu lain."
              action={
                <Link href={hrefWith("/isu", sp, { level: null, tier: null, kind: null })} className="font-semibold text-fg underline">
                  Hapus filter
                </Link>
              }
            />
          ) : (
            <>
              <ul aria-label="Daftar isu periode" className="divide-y divide-line rounded-[var(--radius-md)] border border-line bg-surface md:hidden">
                {shown.map((r) => (
                  <li key={r.key}>
                    <Link href={href(r)} className="flex flex-col gap-2 px-4 py-3 transition-colors duration-[var(--dur-fast)] hover:bg-sunken/60">
                      <span className="flex items-start justify-between gap-3">
                        <span className="font-semibold text-fg">{r.label}</span>
                        <TierChip tier={r.latest.tier} vm={r.latest.vm} />
                      </span>
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-fg-muted">
                        <span>Rata-rata {num(r.avgVm)}</span>
                        <span className="inline-flex items-center gap-1">
                          Δ <Delta value={r.delta} />
                        </span>
                        {trend(r)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <Table
                className="hidden md:block"
                caption="Daftar isu menurut rata-rata Viral Meter periode"
                columns={columns}
                rows={shown}
                rowKey={(r) => r.key}
                rowHref={href}
                sort={first(sp.sort)}
              />
            </>
          )}
        </div>
      )}
    </>
  );
}
