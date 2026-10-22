import { Card, Chip, LevelChip, SectionLegend, Table, type Column } from "@/components/ui";
import { QuadrantScatter } from "@/components/media/QuadrantScatter";
import { cn } from "@/lib/cn";
import { fmtNumber, fmtSigned } from "@/lib/format";
import { TIER_LABEL, tierOf, type ViralConfig } from "@/lib/viral";
import { rankPrograms, shortName, socialNet, verdictSentiment, type ProgramRow } from "./model";
import { TIER_TEXT } from "./ProgramCard";
import { TIER_COLOR } from "@/components/issues/parts";

const VERDICT_TONE = { positif: "positive", netral: "neutral", negatif: "negative" } as const;

/**
 * Program portfolio (old COMINT "Portofolio program prioritas" + "Peta prioritas: Viral Meter × net sentimen"):
 * the map places only programs that have both a VM and a social pro/kontra split; the table lists every program.
 * `articles`: pipeline articles of each program's linked issue over the last 7 news days.
 */
export function Portfolio({
  programs,
  cfg,
  href,
  articles,
  sort,
}: {
  programs: ProgramRow[];
  cfg: ViralConfig;
  href: (key: string) => string;
  articles: Map<string, number>;
  sort: string | null;
}) {
  const mapped = programs.flatMap((p) => {
    const net = socialNet(p);
    return p.vm !== null && net !== null ? [{ p, vm: p.vm, net }] : [];
  });
  const unmapped = programs.filter((p) => !mapped.some((m) => m.p === p));
  const count = (p: ProgramRow) => (p.issueKey ? (articles.get(p.issueKey) ?? 0) : null);

  const columns: Column<ProgramRow>[] = [
    {
      key: "name",
      header: "Program",
      sortValue: (p) => p.name,
      render: (p) => (
        <span className="flex min-w-[9rem] flex-col items-start gap-1">
          <span className="font-semibold text-fg">{p.name}</span>
          {p.level && <LevelChip level={p.level} />}
        </span>
      ),
    },
    {
      key: "vm",
      header: "VM",
      align: "right",
      sortValue: (p) => p.vm,
      render: (p) => {
        const tier = tierOf(p.vm, cfg);
        return (
          <span
            className={cn("num font-bold", tier ? TIER_TEXT[tier] : "text-fg-subtle")}
            title={tier ? TIER_LABEL[tier] : "Belum ada data"}
          >
            {p.vm === null ? "—" : fmtNumber(p.vm, { digits: 1 })}
          </span>
        );
      },
    },
    {
      key: "net",
      header: "Net medsos",
      align: "right",
      sortValue: (p) => socialNet(p),
      render: (p) => {
        const net = socialNet(p);
        return net === null ? (
          <span className="text-fg-subtle">—</span>
        ) : (
          <span className={cn("num font-semibold", net > 0 ? "text-positive-fg" : net < 0 ? "text-negative-fg" : "text-fg")}>
            {fmtSigned(net, { digits: 0 })}
          </span>
        );
      },
    },
    {
      key: "berita",
      header: "Nada berita",
      render: (p) => {
        const v = verdictSentiment(p.newsVerdict);
        return p.newsVerdict ? (
          <Chip tone={v ? VERDICT_TONE[v] : "neutral"}>{p.newsVerdict.replace(/^cenderung\s+/i, "")}</Chip>
        ) : (
          <span className="text-fg-subtle">—</span>
        );
      },
      className: "hidden 2xl:table-cell",
    },
    {
      key: "articles",
      header: "Berita 7 hari",
      align: "right",
      sortValue: count,
      render: (p) => <span className="num text-fg-muted">{fmtNumber(count(p))}</span>,
    },
  ];

  return (
    <section aria-labelledby="pf-h" className="min-w-0">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div>
          <h2 id="pf-h" className="font-display text-md font-black text-fg">
            Portofolio program prioritas
          </h2>
          <p className="text-sm text-fg-subtle">Semua program yang dipantau; klik baris untuk detail</p>
        </div>
        <p className="meta">Kartu program kurasi · berita = pipeline isu terkait, 7 hari</p>
      </header>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <Card title="Peta prioritas: Viral Meter × net sentimen" headingLevel={3} className="min-w-0">
          {mapped.length >= 2 ? (
            <>
              <SectionLegend
                className="mb-3"
                items={[
                  { label: TIER_LABEL.grey, color: TIER_COLOR.grey },
                  { label: TIER_LABEL.gold, color: TIER_COLOR.gold },
                  { label: TIER_LABEL.red, color: TIER_COLOR.red },
                ]}
              />
              <QuadrantScatter
                label="Program menurut net sentimen media sosial dan Viral Meter"
                points={mapped.map(({ p, vm, net }) => {
                  const tier = tierOf(vm, cfg);
                  return {
                    key: p.key,
                    label: shortName(p.name),
                    x: net,
                    y: vm,
                    color: tier ? TIER_COLOR[tier] : "var(--neutral-mark)",
                    value: `VM ${fmtNumber(vm, { digits: 1 })} · net medsos ${fmtSigned(net, { digits: 0 })}`,
                    href: href(p.key),
                  };
                })}
                x={{ min: -100, max: 100, split: 0, label: "← Kontra · net sentimen media sosial · pro →" }}
                y={{ min: 0, max: 100, split: cfg.tierGoldMin, label: "Viral Meter" }}
                quadrants={[
                  "Ramai · kontra: prioritas respons",
                  "Ramai · pro: amplifikasi",
                  "Sepi · kontra: pantau",
                  "Sepi · pro: pertahankan",
                ]}
              />
            </>
          ) : (
            <p className="rounded-[var(--radius-md)] border border-dashed border-line-strong px-4 py-6 text-sm text-fg-muted">
              Peta butuh minimal dua program yang punya Viral Meter dan pro/kontra media sosial.
            </p>
          )}
          {unmapped.length > 0 && (
            <p className="mt-3 text-xs text-fg-subtle">
              Belum dipetakan (VM atau pro/kontra media sosial belum ada): {unmapped.map((p) => p.name).join(", ")}.
            </p>
          )}
        </Card>

        <Table
          caption="Portofolio program prioritas"
          columns={columns}
          rows={rankPrograms(programs)}
          rowKey={(p) => p.key}
          rowHref={(p) => href(p.key)}
          sort={sort}
          sortParam="urut"
          dense
          className="h-fit"
        />
      </div>
    </section>
  );
}
