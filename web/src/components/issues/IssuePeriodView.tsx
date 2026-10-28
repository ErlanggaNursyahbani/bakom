import Link from "next/link";
import { ArrowRight, ChevronLeft } from "lucide-react";
import { ButtonLink, Card, EmptyState, KPI, KPIRow, PageHeader, TierChip } from "@/components/ui";
import { fmtDate, fmtNumber } from "@/lib/format";
import type { IssueBase } from "@/lib/queries/issues";
import type { listLiveIssueArticles } from "@/lib/queries/live";
import type { DateSpan, IssueSeries } from "@/lib/queries/range";
import { coverage, fmtCoverage, rangeDays, rangeLabel, rangeQuery, type RangeState } from "@/lib/range";
import type { ViralConfig } from "@/lib/viral";
import { ArticleList } from "./IssueEvidence";
import { KIND_LABEL, issueHref, type QueryState } from "./model";
import { issuePeriodHeadline, vmByDay } from "./period";
import { VmTrendChart } from "./VmTrendChart";

/**
 * /isu/[key] in range mode: the issue's VM over the period (`s` = its issueSeries entry, null when it has none)
 * and its articles. Pure (OLR renders it too).
 */
export function IssuePeriodView({
  state,
  span,
  issue,
  s,
  cfg,
  live,
  windowLabel,
  sp,
}: {
  state: RangeState;
  span: DateSpan;
  issue: IssueBase;
  s: IssueSeries | null | undefined;
  cfg: ViralConfig;
  live: Awaited<ReturnType<typeof listLiveIssueArticles>>;
  /** fmtWindow of the span's article window. */
  windowLabel: string;
  sp: QueryState;
}) {
  const days = rangeDays(span);
  const eyebrow = `${KIND_LABEL[issue.kind]} · ${rangeLabel(state)}`;
  const back = (
    <Link href={`/isu${rangeQuery(sp)}`} className="mb-4 inline-flex h-10 items-center gap-1 text-sm font-semibold text-fg-muted hover:text-fg">
      <ChevronLeft aria-hidden className="size-4" />
      Semua isu
    </Link>
  );

  if (!s) {
    return (
      <>
        {back}
        <PageHeader eyebrow={eyebrow} title={issue.name} />
        <EmptyState description="Isu ini tidak tercatat di periode yang dipilih. Pilih periode lain di bilah atas." />
      </>
    );
  }

  const values = vmByDay(s.points, days);
  const withVm = s.points.filter((p) => p.vm !== null).length;

  return (
    <>
      {back}
      <PageHeader
        eyebrow={eyebrow}
        title={issuePeriodHeadline(issue.name, s)}
        meta={issue.responsibleKl.length > 0 ? `K/L: ${issue.responsibleKl.join(" · ")}` : undefined}
        actions={
          <ButtonLink href={issueHref(issue.key, s.latest.date)} variant="secondary" icon={<ArrowRight aria-hidden className="size-4" />}>
            Analisis edisi {fmtDate(s.latest.date, "d MMM")}
          </ButtonLink>
        }
      />

      <KPIRow className="mb-10 md:mb-12">
        <KPI
          label="VM terbaru"
          value={s.latest.vm}
          digits={1}
          delta={s.delta ?? undefined}
          good="none"
          adornment={<TierChip tier={s.latest.tier} />}
          hint={s.latest.date === span.to ? "vs awal periode" : `per ${fmtDate(s.latest.date, "d MMM")} · vs awal periode`}
        />
        <KPI label="Rata-rata" value={s.avgVm} digits={1} hint="hari tanpa data tidak dihitung" />
        <KPI label="Puncak" value={s.peak?.vm ?? null} digits={1} hint={s.peak ? fmtDate(s.peak.date, "EEEE, d MMM") : undefined} />
        <KPI label="Hari di tier Tinggi" value={s.daysTinggi} unit={`dari ${fmtNumber(s.points.length)} hari`} />
      </KPIRow>

      <div className="space-y-10 md:space-y-12">
        <Card
          title="Tren Viral Meter"
          description="Skala 0–100, garis putus = ambang tier. Hari tanpa data dibiarkan kosong."
          meta={fmtCoverage(coverage(s.points.map((p) => p.date), span))}
        >
          {withVm > 0 ? (
            <VmTrendChart
              points={days.map((date, i) => ({ date, vm: values[i] }))}
              gold={cfg.tierGoldMin}
              red={cfg.tierRedMin}
              label={`Viral Meter ${issue.name}, ${rangeLabel(state)}: ${fmtNumber(withVm)} hari ada data.`}
            />
          ) : (
            <EmptyState className="py-6" description="Belum ada nilai Viral Meter untuk isu ini di periode ini." />
          )}
        </Card>

        <section aria-labelledby="berita-periode">
          <div className="mb-3">
            <h2 id="berita-periode" className="text-md font-bold text-fg">
              Berita dalam periode
            </h2>
            <p className="meta mt-1">
              Pipeline · {windowLabel} · {fmtNumber(live.total)} berita
              {live.total > live.articles.length && ` · ${fmtNumber(live.articles.length)} terbaru`}
            </p>
          </div>
          {live.articles.length > 0 ? (
            <ArticleList items={live.articles} />
          ) : (
            <EmptyState className="py-6" description="Belum ada berita pipeline untuk isu ini di periode ini." />
          )}
        </section>
      </div>
    </>
  );
}
