import { Card, EmptyState, Table, type Column } from "@/components/ui";
import { fmtNumber } from "@/lib/format";
import { NetValue } from "@/components/people/bits";
import { DivergingBars } from "./DivergingBars";
import { compareOutletTypes, outletTypeLabel, type OutletRow } from "./model";

/** Outlets table (type, volume rank, articles, Score Narasi) + media-type comparison beside it. */
export function OutletsSection({ outlets, sort }: { outlets: OutletRow[]; sort: string | null }) {
  if (outlets.length === 0) return <EmptyState description="Belum ada data media untuk cakupan ini." />;
  const hasArticles = outlets.some((o) => o.articles !== null);
  const types = compareOutletTypes(outlets);

  const columns: Column<OutletRow>[] = [
    {
      key: "outlet",
      header: "Media",
      sortValue: (o) => o.outlet,
      render: (o) => (
        <span className="block min-w-[9rem]">
          <span className="font-semibold text-fg">{o.outlet}</span>
          <span className="block text-xs text-fg-subtle">{outletTypeLabel(o.type)}</span>
        </span>
      ),
    },
    {
      key: "rank",
      header: "Peringkat volume",
      align: "right",
      sortValue: (o) => o.volumeRank,
      render: (o) =>
        o.volumeRank === null ? (
          <span className="text-fg-subtle" title="Di luar peringkat volume">
            —
          </span>
        ) : (
          <span className="num">#{o.volumeRank}</span>
        ),
    },
    ...(hasArticles
      ? [
          {
            key: "articles",
            header: "Artikel",
            align: "right" as const,
            sortValue: (o: OutletRow) => o.articles,
            render: (o: OutletRow) => <span className="num">{fmtNumber(o.articles)}</span>,
          },
        ]
      : []),
    {
      key: "score",
      header: "Score Narasi",
      align: "right",
      sortValue: (o) => o.score,
      render: (o) => <NetValue value={o.score} />,
    },
    {
      key: "note",
      header: "Catatan",
      render: (o) => <span className="line-clamp-2 block min-w-[14rem] text-sm text-fg-muted">{o.note ?? "—"}</span>,
      className: "hidden xl:table-cell",
    },
  ];

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-2">
        <Table
          caption="Media menurut peringkat volume dan Score Narasi"
          columns={columns}
          rows={outlets}
          rowKey={(o) => o.outlet}
          sort={sort}
          sortParam="urut"
          maxHeightClass="max-h-[560px]"
          dense
        />
        {!hasArticles && (
          <p className="text-xs text-fg-subtle">Jumlah artikel per media belum ada data (tidak tercetak di laporan sumber).</p>
        )}
      </div>
      <Card title="Perbandingan jenis media" description="Rata-rata Score Narasi per media" headingLevel={3} className="h-fit">
        <DivergingBars
          label="Rata-rata Score Narasi per jenis media"
          items={types.map((t) => ({
            key: t.type ?? "_none",
            label: t.label,
            sublabel: `${fmtNumber(t.outlets)} media`,
            value: t.meanScore,
          }))}
          compact
        />
        <p className="mt-3 text-xs text-fg-subtle">Rata-rata tanpa bobot karena jumlah artikel per media belum tersedia.</p>
      </Card>
    </div>
  );
}
