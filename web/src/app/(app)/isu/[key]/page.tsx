import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Check, ChevronLeft, X } from "lucide-react";
import { Chip, EmptyState, KPI, KPIRow, LevelChip, PageHeader, TierChip } from "@/components/ui";
import { ArticleList, ClusterList, RecommendationList, StatementList } from "@/components/issues/IssueEvidence";
import { ChangeNote, SourceList } from "@/components/issues/parts";
import { VmTrendChart } from "@/components/issues/VmTrendChart";
import { KIND_LABEL, collectSources, hrefWith, isIssueKey, issueHeadline } from "@/components/issues/model";
import { auditView } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { resolveEditionDate } from "@/lib/edition";
import { fmtDateLong, fmtNumber, fmtPercent } from "@/lib/format";
import type { Params, SearchParams } from "@/lib/page";
import { getIssueDetail } from "@/lib/queries/issues";
import { getViralConfig } from "@/lib/settings";


// Owner: overview-issues
export default async function IsuKeyPage({ params, searchParams }: { params: Params<"key">; searchParams: SearchParams }) {
  const user = await requireUser();
  const [{ key }, sp] = await Promise.all([params, searchParams]);
  if (!isIssueKey(key)) notFound();
  const date = await resolveEditionDate(sp.d);
  if (!date) notFound();

  const [detail, cfg] = await Promise.all([getIssueDetail(date, key), getViralConfig()]);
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
  const eyebrow = `${KIND_LABEL[issue.kind]} · ${fmtDateLong(date)}`;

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
        chips={s.level && <LevelChip level={s.level} />}
        title={issueHeadline(s)}
        description={s.summary ?? undefined}
        meta={issue.responsibleKl.length > 0 ? `K/L: ${issue.responsibleKl.join(" · ")}` : undefined}
      />

      <KPIRow className="mb-10 md:mb-12">
        <KPI label="Viral Meter" value={s.vm} digits={1} delta={s.delta ?? undefined} good="none" adornment={<TierChip tier={s.tier} />} />
        <KPI
          label="Kontra"
          value={s.kontraPct}
          unit="%"
          hint={s.proPct !== null ? `pro ${fmtPercent(s.proPct, { digits: 0 })}` : undefined}
        />
        <KPI label="Porsi berita daring" value={s.onlineShare} unit="%" />
        <KPI label="Porsi media sosial" value={s.socialShare} unit="%" />
      </KPIRow>

      <div className="grid gap-10 lg:grid-cols-12 lg:gap-x-10 lg:gap-y-12">
        <Section id="berubah" title="Kenapa berubah" className="lg:col-span-7">
          <ChangeNote row={s} />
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
          {detail.recommendations.length > 0 ? (
            <RecommendationList items={detail.recommendations} />
          ) : (
            <EmptyState className="py-6" description="Belum ada rekomendasi untuk isu ini di edisi ini." />
          )}
        </Section>

        <Section id="bukti" title="Bukti" className="lg:col-span-12">
          <div className="space-y-8">
            {detail.clusters.length > 0 && (
              <Sub title="Klaster pemberitaan">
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

function Sub({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="mb-3 text-base font-bold text-fg">{title}</h3>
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
