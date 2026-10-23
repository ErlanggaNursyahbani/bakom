import { Search } from "lucide-react";
import { Avatar, Button, Chip, EmptyState, Table, Tabs, TierChip, type Column } from "@/components/ui";
import type { InstitutionListRow } from "@/lib/queries/people";
import { tierOf, type ViralConfig } from "@/lib/viral";
import { AlignmentBar, AlignmentLegend, NetValue, StackedSentiment } from "./bits";
import { institutionRisk, institutionTypeLabel, RISK_LABEL, type InstitutionRisk } from "./model";
import { withParams, type SearchRecord } from "./url";

const RISKS: readonly InstitutionRisk[] = ["tinggi", "sedang", "rendah"];
const RISK_TONE = { tinggi: "negative", sedang: "gold", rendah: "neutral" } as const;
const MAX_QUERY = 80;

/**
 * Instansi tab: K/L with VM (from the K/L series), institutional sentiment, statement mix and derived risk
 * (institutionRisk, documented on /panduan); filters ?jenis, ?risiko and ?cari; row -> drawer (?ki=).
 */
export function InstitutionsPanel({ rows: all, sp, cfg }: { rows: InstitutionListRow[]; sp: SearchRecord; cfg: ViralConfig }) {
  const withRisk = all.map((r) => ({ ...r, risk: institutionRisk(r, cfg) }));
  const cari = typeof sp.cari === "string" ? sp.cari.trim().slice(0, MAX_QUERY) : "";
  const needle = cari.toLocaleLowerCase("id");
  const rows = needle ? withRisk.filter((r) => `${r.abbr} ${r.name}`.toLocaleLowerCase("id").includes(needle)) : withRisk;
  const types = [...new Set(rows.map((r) => r.type ?? "lainnya"))].sort();
  const jenis = typeof sp.jenis === "string" && types.includes(sp.jenis) ? sp.jenis : null;
  const risiko = RISKS.find((r) => r === sp.risiko) ?? null;
  const visible = rows.filter((r) => (!jenis || (r.type ?? "lainnya") === jenis) && (!risiko || r.risk === risiko));
  const ordered = [...visible].sort(
    (a, b) => (b.vm?.vm ?? -1) - (a.vm?.vm ?? -1) || b.counts.total - a.counts.total || a.abbr.localeCompare(b.abbr, "id"),
  );

  const columns: Column<InstitutionListRow & { risk: InstitutionRisk }>[] = [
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
      key: "risk",
      header: "Risiko",
      sortValue: (r) => RISKS.indexOf(r.risk),
      render: (r) => (
        <Chip tone={RISK_TONE[r.risk]} dot>
          {RISK_LABEL[r.risk]}
        </Chip>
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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <form method="get" action="/kl#tampilan" role="search" className="flex min-w-0 flex-[1_1_18rem] items-end gap-2">
          {Object.entries(sp).flatMap(([k, v]) =>
            k === "cari" || k === "ki" || v === undefined ? [] : (Array.isArray(v) ? v : [v]).map((x, i) => <input key={`${k}-${i}`} type="hidden" name={k} value={x} />),
          )}
          <div className="min-w-0 flex-1">
            <label htmlFor="kl-cari" className="mb-1 block text-xs font-semibold text-fg-muted">
              Cari instansi
            </label>
            <input
              id="kl-cari"
              name="cari"
              type="search"
              defaultValue={cari}
              maxLength={MAX_QUERY}
              placeholder="mis. BNPB, Kemenkes"
              className="h-10 w-full rounded-[var(--radius-md)] border border-line-strong bg-surface px-3 text-sm text-fg placeholder:text-fg-subtle hover:border-accent-line focus-visible:border-accent"
            />
          </div>
          <Button type="submit" variant="secondary" icon={<Search aria-hidden className="size-4" />}>
            Cari
          </Button>
        </form>
        <Tabs
          variant="segmented"
          label="Risiko instansi"
          param="risiko"
          defaultValue="semua"
          tabs={[
            { value: "semua", label: "Semua risiko", count: rows.length },
            ...RISKS.map((r) => ({ value: r, label: RISK_LABEL[r], count: rows.filter((x) => x.risk === r).length })),
          ]}
        />
      </div>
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
        rowHref={(r) => withParams("/kl", sp, { ki: r.abbr })}
        sort={typeof sp.urut === "string" ? sp.urut : null}
        sortParam="urut"
        maxHeightClass="max-h-[640px]"
        empty={<EmptyState title="Tidak ada instansi yang cocok" description="Ubah kata pencarian atau filter risiko dan jenis." />}
        dense
      />
    </div>
  );
}
