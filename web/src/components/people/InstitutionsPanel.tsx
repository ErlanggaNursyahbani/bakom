import { Avatar, Table, Tabs, TierChip, type Column } from "@/components/ui";
import type { InstitutionListRow } from "@/lib/queries/people";
import { tierOf, type ViralConfig } from "@/lib/viral";
import { AlignmentBar, AlignmentLegend, NetValue, StackedSentiment } from "./bits";
import { institutionTypeLabel } from "./model";
import { withParams, type SearchRecord } from "./url";

/** Instansi tab: K/L with VM (from the K/L series), institutional sentiment and statement mix; row -> drawer (?ki=). */
export function InstitutionsPanel({ rows, sp, cfg }: { rows: InstitutionListRow[]; sp: SearchRecord; cfg: ViralConfig }) {
  const types = [...new Set(rows.map((r) => r.type ?? "lainnya"))].sort();
  const jenis = typeof sp.jenis === "string" && types.includes(sp.jenis) ? sp.jenis : null;
  const visible = jenis ? rows.filter((r) => (r.type ?? "lainnya") === jenis) : rows;
  const ordered = [...visible].sort(
    (a, b) => (b.vm?.vm ?? -1) - (a.vm?.vm ?? -1) || b.counts.total - a.counts.total || a.abbr.localeCompare(b.abbr, "id"),
  );

  const columns: Column<InstitutionListRow>[] = [
    {
      key: "abbr",
      header: "Instansi",
      sortValue: (r) => r.abbr,
      render: (r) => (
        <span className="flex items-center gap-3 md:min-w-[12rem]">
          <Avatar name={r.name} monogram={r.abbr} images={r} institution />
          <span className="min-w-0">
            <span className="block font-semibold text-fg">{r.abbr}</span>
            {r.name !== r.abbr && <span className="block text-sm text-fg-subtle">{r.name}</span>}
            <StackedSentiment news={r.news} comments={r.comments} />
          </span>
        </span>
      ),
    },
    {
      key: "type",
      header: "Jenis",
      sortValue: (r) => r.type,
      render: (r) => institutionTypeLabel(r.type),
      className: "hidden lg:table-cell",
    },
    {
      key: "vm",
      header: "Viral Meter K/L",
      align: "right",
      sortValue: (r) => r.vm?.vm ?? null,
      render: (r) =>
        r.vm ? (
          <span className="inline-flex flex-col items-end gap-0.5">
            <TierChip tier={tierOf(r.vm.vm, cfg)} vm={r.vm.vm} />
            <span className="text-xs text-fg-subtle">isu {r.vm.topic}</span>
          </span>
        ) : (
          <span className="text-fg-subtle" title="Belum ada data">
            —
          </span>
        ),
    },
    {
      key: "news",
      header: "Sentimen berita",
      align: "right",
      sortValue: (r) => r.news?.value ?? null,
      render: (r) => <NetValue value={r.news?.value ?? null} scope={r.news?.scope} />,
      className: "hidden md:table-cell",
    },
    {
      key: "comments",
      header: "Sentimen komentar",
      align: "right",
      sortValue: (r) => r.comments?.value ?? null,
      render: (r) => <NetValue value={r.comments?.value ?? null} scope={r.comments?.scope} />,
      className: "hidden md:table-cell",
    },
    {
      key: "statements",
      header: "Pernyataan",
      align: "right",
      sortValue: (r) => r.counts.total || null,
      render: (r) => <AlignmentBar counts={r.counts} />,
      className: "hidden sm:table-cell",
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          variant="segmented"
          label="Jenis instansi"
          param="jenis"
          defaultValue="semua"
          tabs={[
            { value: "semua", label: "Semua", count: rows.length },
            ...types.map((t) => ({
              value: t,
              label: institutionTypeLabel(t === "lainnya" ? null : t),
              count: rows.filter((r) => (r.type ?? "lainnya") === t).length,
            })),
          ]}
        />
        <AlignmentLegend />
      </div>
      <Table
        caption="Daftar instansi dengan Viral Meter, sentimen dan jumlah pernyataan"
        columns={columns}
        rows={ordered}
        rowKey={(r) => r.abbr}
        rowHref={(r) => withParams("/tokoh", sp, { ki: r.abbr })}
        sort={typeof sp.urut === "string" ? sp.urut : null}
        sortParam="urut"
        maxHeightClass="max-h-[640px]"
        dense
      />
    </div>
  );
}
