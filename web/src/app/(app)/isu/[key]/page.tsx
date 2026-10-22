import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Check, ChevronLeft, X } from "lucide-react";
import {
  Chip,
  EmptyState,
  FallbackNote,
  InterimSentimentInfo,
  KPI,
  KPIRow,
  LevelChip,
  PageHeader,
  PendingSentiment,
  VmMeter,
} from "@/components/ui";
import { ArticleList, ClusterList, RecommendationList, StatementList } from "@/components/issues/IssueEvidence";
import { ChangeNote, SourceList } from "@/components/issues/parts";
import { VmTrendChart } from "@/components/issues/VmTrendChart";
import { IssuePeriod } from "@/components/issues/IssuePeriod";
import { KIND_LABEL, collectSources, hrefWith, isInterimSentiment, isIssueKey, issueHeadline } from "@/components/issues/model";
import { auditView } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { fmtNumber, fmtPercent } from "@/lib/format";
import type { Params, SearchParams } from "@/lib/page";
import { fmtWindow } from "@/lib/live";
import { getIssueDetail } from "@/lib/queries/issues";
import { getIssueDrivers, getLiveWindow, listLiveIssueArticles } from "@/lib/queries/live";
import { resolvePageRange } from "@/lib/queries/range";
import { getViralConfig } from "@/lib/settings";
import { editionDayLong } from "@/lib/running";
import { getRunning } from "@/lib/edition";

const LIVE_LIMIT = 10;

// Owner: overview-issues
export default async function IsuKeyPage({ params, searchParams }: { params: Params<"key">; searchParams: SearchParams }) {
  const user = await requireUser();
  const [{ key }, sp] = await Promise.all([params, searchParams]);
  if (!isIssueKey(key)) notFound();
  const page = await resolvePageRange(sp);
  if (!page) notFound();
  if (page.state.mode === "range") return <IssuePeriod page={page} issueKey={key} sp={sp} userId={user.id} />;
  const date = page.state.date;

  const win = await getLiveWindow(date);
  const [detail, cfg, live, drivers] = await Promise.all([
    getIssueDetail(date, key),
    getViralConfig(),
    listLiveIssueArticles(key, win, LIVE_LIMIT),
    getIssueDrivers(key, win),
  ]);
  if (!detail) notFound();
  await auditView(user.id, `/isu/${key}`, { d: date });

  const { issue, snapshot: s } = detail;
  const back = (
    <Link
      href={hrefWith("/isu", {}, { d: date })}
      className="mb-4 inline-flex h-10 items-center gap-1 text-sm font-semibold text-fg-muted hover:text-fg"
    >
      <ChevronLeft aria-hidden className="size-4" />
      Semua isu
    </Link>
  );
  const eyebrow = `${KIND_LABEL[issue.kind]} · ${editionDayLong(date, await getRunning())}`;

  if (!s) {
    return (
      <>
        {back}
        <PageHeader eyebrow={eyebrow} title={issue.name} />
        <EmptyState description="Isu ini tidak tercatat di edisi yang dipilih. Pilih edisi lain di bilah atas." />
      </>
    );
  }

  const trend = detail.history.filter((p) => p.vm !== null);
  const interim = isInterimSentiment(s);
  const sources = collectSources([
    s.provenance,
    ...detail.recommendations.map((r) => r.provenance),
    ...detail.clusters.map((c) => c.provenance),
    ...detail.articles.map((a) => a.provenance),
    ...detail.statements.map((st) => st.provenance),
  ]);

  return (
    <>
      {back}
      <PageHeader
        eyebrow={eyebrow}
        chips={
          s.level ? (
            <>
              <LevelChip level={s.level} />
              {interim && <InterimSentimentInfo />}
            </>
          ) : (
            s.kontraPct === null && <PendingSentiment />
          )
        }
        title={issueHeadline(s)}
        description={s.summary ?? undefined}
        meta={issue.responsibleKl.length > 0 ? `K/L: ${issue.responsibleKl.join(" · ")}` : undefined}
      />

      <KPIRow className="mb-10 md:mb-12">
        <KPI
          label="Viral Meter"
          value={s.vm}
          digits={1}
          delta={s.delta ?? undefined}
          good="none"
          hint={<VmMeter vm={s.vm} cfg={cfg} size="md" showValue={false} className="mt-2 basis-full" />}
        />
        <KPI
          label="Kontra"
          value={s.kontraPct}
          unit="%"
          adornment={interim && <InterimSentimentInfo />}
          hint={
            s.proPct !== null
              ? `pro ${fmtPercent(s.proPct, { digits: 0 })}${interim ? " · label sementara" : ""}`
              : s.kontraPct === null
                ? "Menunggu label sentimen (Jev)"
                : undefined
          }
        />
        <KPI label="Porsi berita daring" value={s.onlineShare} unit="%" />
        {/* Pipeline editions have no social-media share (no social source yet): show who carried the issue instead. */}
        {s.socialShare !== null ? (
          <KPI label="Porsi media sosial" value={s.socialShare} unit="%" />
        ) : (
          <KPI
            label="Media pemberita"
            value={drivers.outlets}
            unit="media"
            hint={`${fmtNumber(drivers.articles)} berita · ${fmtWindow(win)}`}
          />
        )}
      </KPIRow>

      <div className="grid gap-10 lg:grid-cols-12 lg:gap-x-10 lg:gap-y-12">
        <Section id="berubah" title="Kenapa berubah" className="lg:col-span-7">
          <ChangeNote row={s} drivers={drivers} />
        </Section>
        <Section id="tren" title="Tren Viral Meter" className="lg:col-span-5">
          {trend.length >= 2 ? (
            <VmTrendChart
              points={trend}
              gold={cfg.tierGoldMin}
              red={cfg.tierRedMin}
              label={`Viral Meter ${issue.name} pada ${fmtNumber(trend.length)} edisi terakhir.`}
            />
          ) : (
            <EmptyState className="py-6" description="Tren muncul setelah isu ini tercatat di minimal dua edisi." />
          )}
        </Section>

        {detail.analysis.length > 0 && (
          <Section id="analisis" title="Analisis" className="lg:col-span-12">
            <ul className="max-w-[72ch] list-disc space-y-2 pl-5 text-base text-fg">
              {detail.analysis.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </Section>
        )}

        {(detail.dos.length > 0 || detail.donts.length > 0) && (
          <Section id="dodont" title="Lakukan dan hindari" className="lg:col-span-12">
            <div className="grid gap-4 md:grid-cols-2">
              <GuidanceList tone="positive" title="Lakukan" items={detail.dos} icon={<Check aria-hidden className="size-4" />} />
              <GuidanceList tone="negative" title="Hindari" items={detail.donts} icon={<X aria-hidden className="size-4" />} />
            </div>
          </Section>
        )}

        <Section id="rekomendasi" title="Rekomendasi" className="lg:col-span-12">
          <FallbackNote from={detail.curated.recommendations} date={date} className="mb-3" />
          {detail.recommendations.length > 0 ? (
            <RecommendationList items={detail.recommendations} />
          ) : (
            <EmptyState className="py-6" description="Belum ada rekomendasi untuk isu ini." />
          )}
        </Section>

        <Section id="bukti" title="Bukti" className="lg:col-span-12">
          <div className="space-y-8">
            <Sub title="Berita terbaru" meta={`Pipeline · ${fmtWindow(win)} · ${fmtNumber(live.total)} berita`}>
              {live.articles.length > 0 ? (
                <ArticleList items={live.articles} />
              ) : (
                <EmptyState className="py-6" description="Belum ada berita pipeline untuk isu ini di jendela edisi ini." />
              )}
            </Sub>
            {detail.clusters.length > 0 && (
              <Sub title="Klaster pemberitaan">
                <FallbackNote from={detail.curated.clusters} date={date} className="mb-3" />
                <ClusterList items={detail.clusters} />
              </Sub>
            )}
            <Sub title="Artikel kunci">
              {detail.articles.length > 0 ? (
                <ArticleList items={detail.articles} />
              ) : (
                <EmptyState className="py-6" description="Belum ada artikel kunci untuk isu ini." />
              )}
            </Sub>
            {detail.statements.length > 0 && (
              <Sub title="Pernyataan pejabat">
                <FallbackNote from={detail.curated.statements} date={date} className="mb-3" />
                <StatementList items={detail.statements} counts={detail.statementCounts} date={date} />
              </Sub>
            )}
            <Sub title="Sumber">
              <SourceList sources={sources} />
            </Sub>
          </div>
        </Section>
      </div>
    </>
  );
}

function Section({ id, title, className, children }: { id: string; title: string; className?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className={className}>
      <h2 id={id} className="mb-4 text-md font-bold text-fg">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Sub({ title, meta, children }: { title: string; meta?: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-3">
        <h3 className="text-base font-bold text-fg">{title}</h3>
        {meta && <p className="meta mt-1">{meta}</p>}
      </div>
      {children}
    </div>
  );
}

function GuidanceList({
  tone,
  title,
  items,
  icon,
}: {
  tone: "positive" | "negative";
  title: string;
  items: string[];
  icon: ReactNode;
}) {
  return (
    <div className="rounded-[var(--radius-md)] border border-line bg-surface p-4 md:p-5">
      <Chip tone={tone} icon={icon}>
        {title}
      </Chip>
      {items.length > 0 ? (
        <ul className="mt-3 space-y-2 text-base text-fg">
          {items.map((t) => (
            <li key={t} className="flex gap-2">
              <span aria-hidden className={tone === "positive" ? "mt-0.5 shrink-0 text-positive-fg" : "mt-0.5 shrink-0 text-negative-fg"}>
                {icon}
              </span>
              <span>{t}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-fg-subtle">Belum ada data.</p>
      )}
    </div>
  );
}
