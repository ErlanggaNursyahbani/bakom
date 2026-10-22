import Link from "next/link";
import { AlignmentChip, Avatar, Chip, EmptyState, Table, buttonClass, type Column } from "@/components/ui";
import { fmtDate, fmtNumber } from "@/lib/format";
import {
  ALIGNMENTS,
  ALIGNMENT_LABEL,
  activeFilterCount,
  filterStatements,
  speakerOf,
  statementClusterLabel,
  type RegisterFilters,
  type StatementRow,
} from "./model";
import { CollapsibleFilters } from "./CollapsibleFilters";
import { withParams, type SearchRecord } from "./url";

const fieldCls =
  "h-10 w-full rounded-[var(--radius-sm)] border border-line-strong bg-surface px-3 text-sm text-fg placeholder:text-fg-subtle";
const labelCls = "mb-1 block text-xs font-semibold text-fg-muted";

/** Statement flags as filled chips (never color alone: the label is the signal). */
export function StatementFlags({ s }: { s: Pick<StatementRow, "isNew" | "isTrigger"> }) {
  if (!s.isNew && !s.isTrigger) return null;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {s.isNew && <Chip tone="neutral">Baru</Chip>}
      {s.isTrigger && <Chip tone="negative-solid">Pemicu</Chip>}
    </span>
  );
}

function FilterForm({ f, clusters, institutions, keep }: { f: RegisterFilters; clusters: string[]; institutions: string[]; keep: Record<string, string> }) {
  return (
    <form method="get" action="/tokoh" className="rounded-[var(--radius-md)] border border-line bg-surface p-4 shadow-1">
      {Object.entries(keep).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <input type="hidden" name="tab" value="register" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2">
          <label htmlFor="reg-q" className={labelCls}>
            Cari ringkasan, penutur, media
          </label>
          <input id="reg-q" name="q" type="search" defaultValue={f.q ?? ""} placeholder="mis. kabut asap, Kapolri" className={fieldCls} />
        </div>
        <div>
          <label htmlFor="reg-kl" className={labelCls}>
            Klaster
          </label>
          <select id="reg-kl" name="kl" defaultValue={f.cluster ?? ""} className={fieldCls}>
            <option value="">Semua klaster</option>
            {clusters.map((c) => (
              <option key={c} value={c}>
                {statementClusterLabel(c)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="reg-al" className={labelCls}>
            Sikap
          </label>
          <select id="reg-al" name="al" defaultValue={f.alignment ?? ""} className={fieldCls}>
            <option value="">Semua sikap</option>
            {ALIGNMENTS.map((a) => (
              <option key={a} value={a}>
                {ALIGNMENT_LABEL[a]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="reg-inst" className={labelCls}>
            Instansi
          </label>
          <select id="reg-inst" name="inst" defaultValue={f.inst ?? ""} className={fieldCls}>
            <option value="">Semua instansi</option>
            {institutions.map((i) => (
              <option key={i} value={i}>
                {i}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="reg-dari" className={labelCls}>
            Dari tanggal
          </label>
          <input id="reg-dari" name="dari" type="date" defaultValue={f.from ?? ""} className={fieldCls} />
        </div>
        <div>
          <label htmlFor="reg-sampai" className={labelCls}>
            Sampai tanggal
          </label>
          <input id="reg-sampai" name="sampai" type="date" defaultValue={f.to ?? ""} className={fieldCls} />
        </div>
        <fieldset className="flex items-end gap-4 pb-2">
          <legend className="sr-only">Tanda</legend>
          <label className="inline-flex items-center gap-2 text-sm font-semibold text-fg">
            <input type="checkbox" name="baru" value="1" defaultChecked={f.isNew} className="size-4 accent-[var(--brand)]" />
            Baru
          </label>
          <label className="inline-flex items-center gap-2 text-sm font-semibold text-fg">
            <input type="checkbox" name="pemicu" value="1" defaultChecked={f.isTrigger} className="size-4 accent-[var(--brand)]" />
            Pemicu
          </label>
        </fieldset>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="submit" className={buttonClass("primary", "sm")}>
          Terapkan
        </button>
        {activeFilterCount(f) > 0 && (
          <Link href={withParams("/tokoh", { ...keep, tab: "register" })} className={buttonClass("ghost", "sm")} scroll={false}>
            Hapus filter
          </Link>
        )}
      </div>
    </form>
  );
}

/**
 * Register pernyataan: URL-driven filters + sortable table; row opens the statement drawer (?item=itemOf(s),
 * the printed no. by default). `keep` = the date params (`{ d }`, or the range params) the filter form carries.
 */
export function RegisterPanel({
  statements,
  filters,
  sp,
  keep,
  itemOf = (s) => String(s.no),
}: {
  statements: StatementRow[];
  filters: RegisterFilters;
  sp: SearchRecord;
  keep: Record<string, string>;
  itemOf?: (s: StatementRow) => string;
}) {
  const rows = filterStatements(statements, filters);
  const clusters = [...new Set(statements.map((s) => s.cluster).filter((c): c is string => !!c))].sort();
  const institutions = [...new Set(statements.map((s) => s.institutionAbbr).filter((c): c is string => !!c))].sort((a, b) =>
    a.localeCompare(b, "id"),
  );

  const columns: Column<StatementRow>[] = [
    {
      key: "no",
      header: "No",
      align: "right",
      sortValue: (s) => s.no,
      render: (s) => <span className="num text-fg-muted">{s.no}</span>,
      className: "w-12",
    },
    {
      key: "date",
      header: "Tanggal",
      sortValue: (s) => s.date,
      render: (s) => <span className="num whitespace-nowrap">{fmtDate(s.date, "d MMM")}</span>,
      className: "hidden sm:table-cell",
    },
    {
      key: "speaker",
      header: "Penutur",
      sortValue: (s) => speakerOf(s),
      render: (s) => (
        <span className="flex min-w-[9rem] items-start gap-2.5">
          <Avatar name={speakerOf(s)} images={s} institution={!s.officialSlug} size={28} className="mt-0.5" />
          <span className="min-w-0">
            <span className="block font-semibold text-fg">{speakerOf(s)}</span>
            <span className="block text-sm text-fg-subtle">{s.institutionAbbr ?? s.speakerPosition ?? ""}</span>
          </span>
        </span>
      ),
    },
    {
      key: "summary",
      header: "Ringkasan",
      render: (s) => (
        <span className="block min-w-[16rem]">
          <span className="line-clamp-2 text-fg">{s.summary}</span>
          <span className="mt-0.5 block text-xs text-fg-subtle">{statementClusterLabel(s.cluster)}</span>
        </span>
      ),
      className: "hidden md:table-cell",
    },
    {
      key: "alignment",
      header: "Sikap",
      sortValue: (s) => ALIGNMENTS.indexOf(s.alignment),
      render: (s) => (
        <span className="inline-flex flex-col items-start gap-1">
          <AlignmentChip alignment={s.alignment} />
          <StatementFlags s={s} />
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <CollapsibleFilters active={activeFilterCount(filters)}>
        <FilterForm f={filters} clusters={clusters} institutions={institutions} keep={keep} />
      </CollapsibleFilters>
      <p className="text-sm text-fg-muted" role="status">
        Menampilkan <span className="num font-semibold text-fg">{fmtNumber(rows.length)}</span> pernyataan
        {activeFilterCount(filters) > 0 ? " sesuai filter" : ""}.
      </p>
      <Table
        caption="Register pernyataan pejabat"
        columns={columns}
        rows={rows}
        rowKey={(s) => String(s.id)}
        rowHref={(s) => withParams("/tokoh", sp, { item: itemOf(s) })}
        sort={typeof sp.urut === "string" ? sp.urut : null}
        sortParam="urut"
        maxHeightClass="max-h-[720px]"
        dense
        empty={<EmptyState description="Tidak ada pernyataan yang cocok dengan filter ini." />}
      />
    </div>
  );
}
