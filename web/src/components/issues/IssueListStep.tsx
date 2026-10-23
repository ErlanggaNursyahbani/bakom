import Link from "next/link";
import { EmptyState, InterimSentimentNote, LevelChip, PendingSentiment, SectionPanel, Sparkline, Table, VmMeter, type Column } from "@/components/ui";
import { fmtNumber } from "@/lib/format";
import { first } from "@/lib/page";
import type { ViralConfig } from "@/lib/viral";
import { FilterBar } from "./FilterBar";
import { Delta, IssueName, IssueStackList, Pct } from "./parts";
import {
  LEVEL_SEVERITY,
  filterIssues,
  hrefWith,
  issuesMovesTakeaway,
  parseIssueFilters,
  sentimentInterim,
  sentimentPending,
  type IssueRow,
  type QueryState,
} from "./model";

/** Columns dropped when no issue of the edition has a value (e.g. pipeline editions before sentiment labels). */
const OPTIONAL: Record<string, (r: IssueRow) => unknown> = {
  kontra: (r) => r.kontraPct,
  online: (r) => r.onlineShare,
  social: (r) => r.socialShare,
  level: (r) => r.level,
  trigger: (r) => r.trigger,
};

/** "Daftar isu" step (one day): filters, then the issue table; a row opens the issue drawer (?item=). */
export function IssueListStep({ rows, history, cfg, sp }: { rows: IssueRow[]; history: Map<string, (number | null)[]>; cfg: ViralConfig; sp: QueryState }) {
  const filters = parseIssueFilters(sp);
  const shown = filterIssues(rows, filters);
  const drawerHref = (r: IssueRow) => hrefWith("/isu", sp, { item: r.key });
  const allColumns: Column<IssueRow>[] = [
    { key: "isu", header: "Isu", render: (r) => <IssueName row={r} />, sortValue: (r) => r.label },
    { key: "vm", header: "Viral Meter", className: "min-w-52", render: (r) => <VmMeter vm={r.vm} cfg={cfg} />, sortValue: (r) => r.vm },
    {
      key: "tren",
      header: "Tren",
      className: "hidden lg:table-cell",
      render: (r) => {
        const vms = history.get(r.key) ?? [];
        const known = vms.filter((v): v is number => v !== null);
        return (
          <Sparkline
            values={vms}
            domain={[0, 100]}
            width={80}
            height={24}
            className="text-fg-muted"
            label={
              known.length >= 2
                ? `VM ${fmtNumber(known.length)} edisi terakhir: ${fmtNumber(known[0], { digits: 0 })} ke ${fmtNumber(known[known.length - 1], { digits: 0 })}`
                : "Tren belum tersedia"
            }
          />
        );
      },
    },
    { key: "delta", header: "Δ", align: "right", render: (r) => <Delta value={r.delta} />, sortValue: (r) => r.delta },
    { key: "kontra", header: "Kontra", align: "right", render: (r) => <Pct value={r.kontraPct} />, sortValue: (r) => r.kontraPct },
    { key: "online", header: "Daring", align: "right", className: "hidden lg:table-cell", render: (r) => <Pct value={r.onlineShare} />, sortValue: (r) => r.onlineShare },
    { key: "social", header: "Medsos", align: "right", className: "hidden lg:table-cell", render: (r) => <Pct value={r.socialShare} />, sortValue: (r) => r.socialShare },
    {
      key: "level",
      header: "Level",
      render: (r) => (r.level ? <LevelChip level={r.level} /> : <span className="text-fg-subtle">—</span>),
      sortValue: (r) => (r.level ? LEVEL_SEVERITY[r.level] : null),
    },
    {
      key: "trigger",
      header: "Pemicu",
      className: "hidden xl:table-cell max-w-[22rem]",
      render: (r) => <span className="line-clamp-2 text-sm text-fg-muted">{r.trigger ?? "—"}</span>,
    },
  ];
  const columns = allColumns.filter((c) => !OPTIONAL[c.key] || rows.some((r) => OPTIONAL[c.key](r) !== null));

  return (
    <SectionPanel title="Daftar isu" description={`${issuesMovesTakeaway(rows)} Diurutkan menurut Viral Meter; pilih isu untuk alasan perubahan, arahan, dan bukti.`}>
      {rows.length === 0 ? (
        <EmptyState description="Edisi ini belum memuat data isu." />
      ) : (
        <div className="space-y-5">
          <FilterBar rows={rows} filters={filters} query={sp} />
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="text-sm text-fg-muted" aria-live="polite">
              Menampilkan <span className="num font-semibold text-fg">{fmtNumber(shown.length)}</span> dari <span className="num">{fmtNumber(rows.length)}</span> isu
            </p>
            {sentimentPending(rows) && (
              <p className="flex flex-wrap items-center gap-2 text-sm text-fg-subtle">
                <PendingSentiment />
                Kontra dan level muncul setelah label sentimen (Jev) masuk.
              </p>
            )}
            {sentimentInterim(rows) && <InterimSentimentNote />}
          </div>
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
              <IssueStackList rows={shown} hrefFor={drawerHref} label="Daftar isu" className="md:hidden" />
              <Table
                className="hidden md:block"
                caption="Daftar isu menurut Viral Meter"
                columns={columns}
                rows={shown}
                rowKey={(r) => r.key}
                rowHref={drawerHref}
                sort={first(sp.sort)}
              />
            </>
          )}
        </div>
      )}
    </SectionPanel>
  );
}
