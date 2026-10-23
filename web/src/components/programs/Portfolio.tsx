import { Card, Chip, LevelChip, SectionLegend, Table, type ChipTone, type Column } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtDate, fmtNumber, fmtSigned } from "@/lib/format";
import { TIER_LABEL, tierOf, type ViralConfig } from "@/lib/viral";
import { MIN_SAMPLE, portfolioRisk, shortName, type PortfolioRow, type PortfolioSource, type Risk } from "./model";
import { PriorityMap } from "./PriorityMap";
import { TIER_TEXT } from "./ProgramCard";

const RISK: Record<Risk, { label: string; tone: ChipTone; why: string }> = {
  tinggi: { label: "Tinggi", tone: "negative", why: "Ramai dan kontra: prioritas respons" },
  sedang: { label: "Sedang", tone: "gold", why: "Kontra tetapi di bawah ambang pantau: pantau" },
  rendah: { label: "Rendah", tone: "neutral", why: "Net pro atau berimbang" },
};

const RISK_RANK: Record<Risk, number> = { tinggi: 3, sedang: 2, rendah: 1 };

const SOURCE: Record<PortfolioSource, { net: string; note: string }> = {
  kurasi: { net: "net sentimen media sosial", note: "Kartu program kurasi: VM dan pro/kontra media sosial dari Daily Brief" },
  pipeline: {
    net: "net sentimen isu terkait",
    note: "Snapshot isu terkait: VM dan pro/kontra isu yang terhubung dengan tiap program (pipeline: artikel berlabel)",
  },
};

const gapText = (r: PortfolioRow) =>
  r.vm === null ? "VM belum ada" : r.netGap === "small" ? "sampel terlalu kecil, tidak disimpulkan" : "pro/kontra belum terukur";

/**
 * Program portfolio (old COMINT v4.5 "Peta prioritas: Viral Meter × net sentimen", full width, above the
 * "Portofolio program prioritas" table). The map places programs with both values; the rest are listed with the
 * reason. `#` is shared between map and table. `articles`: pipeline articles of each linked issue, last 7 days.
 */
export function Portfolio({
  rows,
  source,
  asOf,
  cfg,
  href,
  articles,
  sort,
}: {
  rows: PortfolioRow[];
  source: PortfolioSource;
  /** Edition the VM and pro/kontra come from. */
  asOf: string;
  cfg: ViralConfig;
  href: (key: string) => string;
  articles: Map<string, number>;
  sort: string | null;
}) {
  const watch = cfg.tierGoldMin;
  const mapped = rows.flatMap((r) =>
    r.vm !== null && r.net !== null
      ? [{ key: r.key, no: r.no, label: shortName(r.name), vm: r.vm, net: r.net, href: href(r.key) }]
      : [],
  );
  const unmapped = rows.filter((r) => r.vm === null || r.net === null);
  const count = (r: PortfolioRow) => (r.issueKey ? (articles.get(r.issueKey) ?? 0) : null);
  const risk = (r: PortfolioRow) => portfolioRisk(r.vm, r.net, watch);

  const columns: Column<PortfolioRow>[] = [
    {
      key: "no",
      header: "#",
      sortValue: (r) => r.no,
      render: (r) => (
        <span className="num text-fg-subtle">
          {r.no}
          <span className="sr-only">. {r.name}</span>
        </span>
      ),
      className: "w-10",
    },
    {
      key: "name",
      header: "Program",
      sortValue: (r) => r.name,
      render: (r) => (
        <span className="flex min-w-[9rem] flex-col items-start gap-1">
          <span className="font-semibold text-fg">{r.name}</span>
          {r.level && <LevelChip level={r.level} />}
        </span>
      ),
    },
    {
      key: "vm",
      header: "VM",
      align: "right",
      sortValue: (r) => r.vm,
      render: (r) => {
        const tier = tierOf(r.vm, cfg);
        return (
          <span className={cn("num font-bold", tier ? TIER_TEXT[tier] : "text-fg-subtle")} title={tier ? TIER_LABEL[tier] : "Belum ada data"}>
            {r.vm === null ? "—" : fmtNumber(r.vm, { digits: 1 })}
          </span>
        );
      },
    },
    {
      key: "net",
      header: "Net",
      align: "right",
      sortValue: (r) => r.net,
      render: (r) =>
        r.net === null ? (
          <span className="text-xs text-fg-subtle" title={gapText(r)}>
            {r.netGap === "small" ? "sampel kecil" : "—"}
          </span>
        ) : (
          <span className={cn("num font-semibold", r.net > 0 ? "text-positive-fg" : r.net < 0 ? "text-negative-fg" : "text-fg")}>
            {fmtSigned(r.net, { digits: 0 })}
          </span>
        ),
    },
    {
      key: "articles",
      header: "Berita 7 hari",
      align: "right",
      sortValue: count,
      render: (r) => <span className="num text-fg-muted">{fmtNumber(count(r))}</span>,
    },
    {
      key: "risk",
      header: "Risiko",
      sortValue: (r) => {
        const k = risk(r);
        return k ? RISK_RANK[k] : null;
      },
      render: (r) => {
        const k = risk(r);
        return k ? (
          <Chip tone={RISK[k].tone} dot title={RISK[k].why}>
            {RISK[k].label}
          </Chip>
        ) : (
          <span className="text-fg-subtle" title="Butuh VM dan net">
            —
          </span>
        );
      },
    },
    {
      key: "issue",
      header: "Isu utama",
      render: (r) => <span className="text-sm text-fg-muted">{r.issueName ?? "Belum terhubung ke isu"}</span>,
      className: "hidden md:table-cell",
    },
  ];

  return (
    <section aria-labelledby="pf-h" className="min-w-0 space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div>
          <h2 id="pf-h" className="font-display text-md font-black text-fg">
            Portofolio program prioritas
          </h2>
          <p className="text-sm text-fg-subtle">{SOURCE[source].note}</p>
        </div>
        <p className="meta">
          Edisi {fmtDate(asOf, "d MMM yyyy")} · {fmtNumber(rows.length)} program · berita = pipeline isu terkait, 7 hari
        </p>
      </header>

      <Card
        title="Peta prioritas: Viral Meter × net sentimen"
        headingLevel={3}
        description={`Posisi tiap program; garis emas = ambang pantau VM ${fmtNumber(watch)}. Klik bulatan untuk detail.`}
      >
        {mapped.length >= 2 ? (
          <>
            <SectionLegend
              className="mb-3"
              items={[
                { label: "Net pro (≥ +10)", color: "var(--positive)" },
                { label: "Berimbang", color: "var(--neutral-mark)" },
                { label: "Net kontra (≤ −10)", color: "var(--negative)" },
                { label: `Ambang pantau VM ${fmtNumber(watch)}`, color: "var(--gold)", shape: "dash" },
              ]}
            />
            <PriorityMap points={mapped} watch={watch} netLabel={SOURCE[source].net} />
          </>
        ) : (
          <p className="rounded-[var(--radius-md)] border border-dashed border-line-strong px-4 py-6 text-sm text-fg-muted">
            Peta butuh minimal dua program yang punya Viral Meter dan pro/kontra terukur.
          </p>
        )}
        {unmapped.length > 0 && (
          <p className="mt-3 text-sm text-fg-subtle">
            <span className="font-semibold text-fg-muted">Belum dipetakan:</span>{" "}
            {unmapped.map((r) => `${shortName(r.name)} (${gapText(r)})`).join(", ")}.
          </p>
        )}
      </Card>

      <Table
        caption="Portofolio program prioritas"
        columns={columns}
        rows={rows}
        rowKey={(r) => r.key}
        rowHref={(r) => href(r.key)}
        sort={sort}
        sortParam="urut"
        dense
      />
      <p className="text-xs text-fg-subtle">
        Risiko dibaca dari posisi di peta: Tinggi = net kontra dan VM di atas ambang pantau, Sedang = net kontra di
        bawah ambang, Rendah = net pro atau berimbang. Pro/kontra tidak disimpulkan bila sampelnya kecil:
        di bawah {MIN_SAMPLE} artikel berlabel (pipeline) atau dicatat brief sebagai percakapan sangat sedikit.
      </p>
    </section>
  );
}
