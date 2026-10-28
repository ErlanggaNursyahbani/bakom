import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { BlufCard, Card, EmptyState, KPI, KPIRow, Reveal } from "@/components/ui";
import { hrefWith, type QueryState } from "@/components/issues/model";
import { periodIssueHref, periodTakeaway, reachedTinggi, topRiser } from "@/components/issues/period";
import { fmtDate, fmtDateTime, fmtNumber, fmtSigned } from "@/lib/format";
import type { Arahan } from "@/lib/queries/overview";
import type { IssueSeriesResult, PageRange } from "@/lib/queries/range";
import { coverage, fmtCoverage, rangeDays, rangeLabel, rangeQuery, type Coverage } from "@/lib/range";
import type { ViralConfig } from "@/lib/viral";
import { ArahanList } from "./ArahanList";
import { ArticleBars } from "./ArticleBars";
import { VmHeatmap } from "./VmHeatmap";

const HL = { negative: "hl-negative", gold: "hl-gold" } as const;

/** A dataset's own coverage, only when it differs from the editions' (the KPI already states that one). */
const ownCoverage = (c: Coverage, page: Coverage) => (c.available === page.available ? undefined : fmtCoverage(c));

/** What Hari Ini in range mode shows (HariIniPeriod loads it; the OLR build gets it as JSON). */
export interface HariIniPeriodData {
  page: PageRange;
  vm: IssueSeriesResult;
  art: { total: number; tagged: number; perDay: { date: string; articles: number }[] };
  /** Editions in the span: curated ones and all. */
  eds: { curated: number; total: number };
  cfg: ViralConfig;
  arahan: Arahan[];
  arahanDate: string | null;
}

/** Hari Ini (/) in range mode: the period at a glance. `geo` = the province map section (GeoSection over page.window). */
export function HariIniPeriodView({ data, sp, geo }: { data: HariIniPeriodData; sp: QueryState; geo: ReactNode }) {
  const { page, vm, art, cfg, arahan, arahanDate } = data;
  const { span } = page;
  const days = rangeDays(span);
  const t = periodTakeaway(vm.issues, days.length);
  const riser = topRiser(vm.issues);
  const curated = data.eds.curated;
  const live = span.to === page.latest;
  const issuesHref = `/isu${rangeQuery(sp)}`;

  return (
    <>
      <BlufCard
        className="mb-6 md:mb-8"
        eyebrow={`Brief periode · ${rangeLabel(page.state)}`}
        title={
          <>
            <span className={t.tone ? HL[t.tone] : undefined}>{t.lead}</span>
            {t.rest}
          </>
        }
        meta={`Berita s.d. ${fmtDateTime(page.window.to)} · ${fmtNumber(vm.issues.length)} isu dipantau`}
      />

      <KPIRow className="mb-6 md:mb-8">
        <KPI
          label="Isu sempat bertier Tinggi"
          value={vm.issues.length ? reachedTinggi(vm.issues) : null}
          unit="isu"
          hint="minimal satu hari dalam periode"
          href={hrefWith("/isu", sp, { sort: "tinggi:desc" })}
        />
        <KPI
          label="Naik paling tajam"
          value={riser ? fmtSigned(riser.delta, { digits: 1 }) : null}
          hint={
            riser
              ? `${riser.label} · VM awal → akhir periode`
              : vm.issues.some((s) => s.delta !== null)
                ? "Tidak ada isu yang naik"
                : "Perlu minimal dua hari data"
          }
          href={riser ? periodIssueHref(riser.key, sp) : undefined}
        />
        <KPI label="Berita pipeline" value={art.total} unit="berita" hint={`${fmtNumber(art.tagged)} terkait isu`} />
        <KPI
          label="Data tersedia"
          value={page.coverage.available}
          unit={`dari ${fmtNumber(page.coverage.total)} hari`}
          hint={`${fmtNumber(curated)} edisi kurasi · ${fmtNumber(data.eds.total - curated)} pipeline`}
        />
      </KPIRow>

      <div className="mb-6 md:mb-8">
        {geo}
      </div>

      <Reveal className="grid gap-4 *:min-w-0 lg:grid-cols-12">
        <Card
          className="lg:col-span-12"
          title="Viral Meter per isu per hari"
          description="Satu sel = VM isu pada hari itu; ▲/▼ dibanding hari sebelumnya yang ada datanya. Isu diurutkan menurut VM terakhir; klik isu untuk tren dan berita periodenya."
          meta={ownCoverage(coverage(vm.days, span), page.coverage)}
          actions={
            <Link href={issuesHref} className="inline-flex h-10 items-center gap-1 text-sm font-semibold text-fg-muted hover:text-fg">
              Tabel isu
              <ArrowRight aria-hidden className="size-4" />
            </Link>
          }
        >
          {vm.issues.length === 0 ? (
            <EmptyState description="Belum ada snapshot Viral Meter di periode ini. Pilih periode lain di bilah atas." />
          ) : (
            <VmHeatmap series={vm.issues} days={days} cfg={cfg} hrefFor={(key) => periodIssueHref(key, sp)} />
          )}
        </Card>

        <Card
          className="lg:col-span-7 lg:self-start"
          title="Volume berita per hari"
          description={`Berita daring pipeline per hari berita, 07.00–07.00 WIB${live ? `; ${fmtDate(span.to, "d MMM")} masih berjalan` : ""}.`}
          meta={ownCoverage(coverage(art.perDay.map((p) => p.date), span), page.coverage)}
        >
          {art.total === 0 ? (
            <EmptyState description="Belum ada berita pipeline di periode ini." />
          ) : (
            <ArticleBars perDay={art.perDay} days={days} partialDay={live ? span.to : null} />
          )}
        </Card>

        <ArahanList
          items={arahan}
          date={span.to}
          from={arahanDate}
          periodFrom={span.from}
          hrefFor={(key) => periodIssueHref(key, sp)}
          className="lg:col-span-5 lg:self-start"
        />
      </Reveal>
    </>
  );
}
