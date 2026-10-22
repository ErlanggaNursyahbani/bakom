import { Avatar, Table, Tabs, type Column } from "@/components/ui";
import type { OfficialListRow } from "@/lib/queries/people";
import { AlignmentBar, AlignmentLegend, NetValue, StackedSentiment } from "./bits";
import { groupLabel } from "./model";
import { withParams, type SearchRecord } from "./url";

/**
 * Pejabat tab: news and comment sentiment as two columns, statement mix per official; row -> /tokoh/[slug].
 * `keep` = the date params the row links carry.
 */
export function OfficialsPanel({ rows, sp, keep }: { rows: OfficialListRow[]; sp: SearchRecord; keep: SearchRecord }) {
  const groups = [...new Set(rows.map((r) => r.group ?? "lainnya"))].sort();
  const grp = typeof sp.grp === "string" && groups.includes(sp.grp) ? sp.grp : null;
  const visible = grp ? rows.filter((r) => (r.group ?? "lainnya") === grp) : rows;
  // Default order: officials with the most statements first, then those with any measured sentiment.
  const ordered = [...visible].sort(
    (a, b) =>
      b.counts.total - a.counts.total ||
      Number(!!b.news || !!b.comments) - Number(!!a.news || !!a.comments) ||
      a.name.localeCompare(b.name, "id"),
  );

  const columns: Column<OfficialListRow>[] = [
    {
      key: "name",
      header: "Pejabat",
      sortValue: (r) => r.name,
      render: (r) => (
        <span className="flex items-center gap-3 md:min-w-[14rem]">
          <Avatar name={r.name} images={r} />
          <span className="min-w-0">
            <span className="block font-semibold text-fg">{r.name}</span>
            {r.position && <span className="block text-sm text-fg-subtle">{r.position}</span>}
            <StackedSentiment news={r.news} comments={r.comments} />
          </span>
        </span>
      ),
    },
    {
      key: "inst",
      header: "K/L",
      sortValue: (r) => r.institutionAbbr,
      render: (r) => r.institutionAbbr ?? "—",
      className: "hidden md:table-cell",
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
          label="Kelompok pejabat"
          param="grp"
          defaultValue="semua"
          tabs={[
            { value: "semua", label: "Semua", count: rows.length },
            ...groups.map((g) => ({
              value: g,
              label: groupLabel(g === "lainnya" ? null : g),
              count: rows.filter((r) => (r.group ?? "lainnya") === g).length,
            })),
          ]}
        />
        <AlignmentLegend />
      </div>
      <Table
        caption="Daftar pejabat dengan sentimen berita, sentimen komentar dan jumlah pernyataan"
        columns={columns}
        rows={ordered}
        rowKey={(r) => r.slug}
        rowHref={(r) => withParams(`/tokoh/${encodeURIComponent(r.slug)}`, keep)}
        sort={typeof sp.urut === "string" ? sp.urut : null}
        sortParam="urut"
        maxHeightClass="max-h-[640px]"
        dense
      />
    </div>
  );
}
