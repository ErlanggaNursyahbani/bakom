import { notFound } from "next/navigation";
import { ArrowLeft, MessageSquareQuote } from "lucide-react";
import {
  BlufCard,
  ButtonLink,
  Card,
  Chip,
  EmptyState,
  FallbackNote,
  KPI,
  KPIRow,
  LevelChip,
  SectionLegend,
  SentimentChip,
  Sparkline,
  StatusChip,
} from "@/components/ui";
import { NetValue, ProvenanceNote } from "@/components/people/bits";
import { withParams } from "@/components/people/url";
import { addDays, rangeQuery } from "@/lib/range";
import { Recommendations } from "@/components/programs/Recommendations";
import { StackedBar } from "@/components/programs/StackedBar";
import {
  parseNewsSentiment,
  parseSubtopics,
  MIN_SAMPLE,
  programTakeaway,
  readSplit,
  type SplitReading,
  verdictSentiment,
} from "@/components/programs/model";
import { auditView } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { fmtDate, fmtNumber, fmtSigned } from "@/lib/format";
import type { Params, SearchParams } from "@/lib/page";
import { latestEditionWith } from "@/lib/queries/editions";
import { getLiveWindow } from "@/lib/queries/live";
import {
  countIssueArticles,
  getProgram,
  getProgramScoreSeries,
  listProgramIssues,
  listProgramRecommendations,
} from "@/lib/queries/programs";
import { resolvePageRange } from "@/lib/queries/range";
import { getViralConfig } from "@/lib/settings";
import { TIER_LABEL, tierOf } from "@/lib/viral";
import { editionLabel } from "@/lib/running";
import { getRunning } from "@/lib/edition";

const TREND_DAYS = 7;
const VERDICT_TONE = {
  positif: "positive",
  netral: "neutral",
  negatif: "negative",
} as const;

export default async function ProgramKeyPage({ params, searchParams }: { params: Params<"key">; searchParams: SearchParams }) {
  const user = await requireUser();
  const [{ key }, sp] = await Promise.all([params, searchParams]);
  // A day, or the last day of the chooser's range (the profile is per edition; sections fall back below).
  const date = (await resolvePageRange(sp))?.span.to;
  if (!date) return <EmptyState description="Belum ada edisi yang dimuat." />;

  const [progDate, recDate] = await Promise.all([
    latestEditionWith("program_snapshots", date),
    latestEditionWith("recommendations", date),
  ]);
  const program = await getProgram(progDate ?? date, decodeURIComponent(key));
  if (!program) notFound();
  await auditView(user.id, `/program/${program.key}`, { d: date });

  const win = await getLiveWindow(date);
  const [recs, trend, cfg, articles, issues] = await Promise.all([
    recDate ? listProgramRecommendations(recDate, program.issueKey) : Promise.resolve([]),
    getProgramScoreSeries(date, program.key, TREND_DAYS),
    getViralConfig(),
    countIssueArticles(program.issueKey ? [program.issueKey] : [], {
      from: new Date(`${addDays(date, -TREND_DAYS)}T07:00:00+07:00`),
      to: win.to,
    }),
    listProgramIssues(date),
  ]);
  const tier = tierOf(program.vm, cfg);
  // Old COMINT rule "sampel <10, tidak disimpulkan" on both splits (curated briefs print no n, only the note).
  const social = readSplit(program.socialPro, program.socialKontra, null, program.socialNote);
  const split = social.kind === "ok" ? social.split : null;
  // Only a pipeline snapshot carries a labelled count; a curated issue snapshot repeats the brief's numbers.
  const linked = issues.find((p) => p.key === program.key && p.labelled !== null) ?? null;
  const labelled = linked ? readSplit(linked.proPct, linked.kontraPct, linked.labelled) : null;
  const news = parseNewsSentiment(program.newsSentiment);
  const subtopics = parseSubtopics(program.subtopics);
  const verdict = verdictSentiment(program.newsVerdict);
  // Nothing measured at all: say so once instead of five empty cards.
  const nothing = !split && !news && !program.newsVerdict && !subtopics.length && !program.topCommentParaphrase && !recs.length;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <ButtonLink
          href={`/program${rangeQuery(sp)}`}
          variant="ghost"
          size="sm"
          icon={<ArrowLeft aria-hidden className="size-4" />}
          className="-ml-3"
        >
          Program prioritas
        </ButtonLink>
        {program.issueKey && (
          <ButtonLink
            href={withParams(`/isu/${encodeURIComponent(program.issueKey)}`, { d: date })}
            variant="secondary"
            size="sm"
          >
            Buka isu terkait
          </ButtonLink>
        )}
      </div>

      <BlufCard
        eyebrow={`${program.name} · ${editionLabel(date, await getRunning())}`}
        chips={program.level && <LevelChip level={program.level} />}
        title={programTakeaway(program)}
        status={{
          label: "Viral Meter",
          value: program.vm === null ? "—" : fmtNumber(program.vm, { digits: 1 }),
          tone: tier === "red" ? "negative" : tier === "gold" ? "gold" : "default",
          chip: tier ? (
            <StatusChip tone={tier === "red" ? "negative" : tier === "gold" ? "gold" : "neutral"}>{TIER_LABEL[tier]}</StatusChip>
          ) : undefined,
        }}
        className="mb-6"
      >
        {program.socialNote ? `Media sosial: ${program.socialNote}.` : undefined}
      </BlufCard>

      <KPIRow className="mb-6">
        <KPI
          label="Score Narasi berita"
          value={news?.score ?? null}
          digits={0}
          tone={news?.score == null ? "default" : news.score < 0 ? "alert" : "positive"}
          hint={news?.window ?? "Belum ada data"}
        />
        <KPI
          label="Kontra media sosial"
          value={split?.kontra ?? null}
          unit="%"
          digits={0}
          tone={split && split.kontra > 50 ? "alert" : "default"}
          hint={
            split
              ? "dari komentar dan unggahan berlabel"
              : social.kind === "small"
                ? "Sampel terlalu kecil, tidak disimpulkan"
                : (program.socialNote ?? "Belum terukur")
          }
        />
        <KPI
          label="Berita 7 hari"
          value={program.issueKey ? (articles.get(program.issueKey) ?? 0) : null}
          tone="blue"
          hint={program.issueKey ? "pipeline, isu terkait" : "Program belum terhubung ke isu"}
        />
      </KPIRow>

      <FallbackNote from={progDate} date={date} className="mb-4" />
      {nothing ? (
        <EmptyState
          title="Program ini belum terukur di edisi ini"
          description="Media sosial, berita, subtopik dan rekomendasi untuk program ini belum dimuat. Pilih edisi lain di bilah atas."
        />
      ) : (
        <>
          {(split || news) && (
            <SectionLegend
              className="mb-4"
              items={[
                { label: "Pro / positif", color: "var(--positive)" },
                { label: "Netral", color: "var(--neutral)" },
                { label: "Kontra / negatif", color: "var(--negative)" },
              ]}
            />
          )}

          <div className="mb-10 grid gap-6 lg:grid-cols-2">
            <Card title="Media sosial" description="Pro vs kontra di komentar dan unggahan">
              {split ? (
                <StackedBar
                  label="Media sosial"
                  segments={[
                    {
                      key: "pro",
                      label: "Pro",
                      value: split.pro,
                      color: "var(--positive)",
                    },
                    {
                      key: "kontra",
                      label: "Kontra",
                      value: split.kontra,
                      color: "var(--negative)",
                    },
                  ]}
                />
              ) : (
                <SmallSample reading={social} note={program.socialNote} />
              )}
              {split && program.socialNote && <p className="mt-3 text-sm text-fg-muted">{program.socialNote}</p>}
            </Card>

            <Card
              title="Berita"
              description={news?.window ?? "Vonis pemberitaan"}
              actions={
                program.newsVerdict ? (
                  <Chip tone={verdict ? VERDICT_TONE[verdict] : "neutral"}>{program.newsVerdict}</Chip>
                ) : undefined
              }
            >
              {news ? (
                <div className="space-y-4">
                  <StackedBar
                    label="Sentimen berita"
                    segments={[
                      {
                        key: "pos",
                        label: "Positif",
                        value: news.positivePct,
                        color: "var(--positive)",
                      },
                      {
                        key: "neu",
                        label: "Netral",
                        value: news.neutralPct,
                        color: "var(--neutral)",
                      },
                      {
                        key: "neg",
                        label: "Negatif",
                        value: news.negativePct,
                        color: "var(--negative)",
                      },
                    ]}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-fg-muted">
                    <span className="inline-flex items-center gap-2">
                      Score Narasi <NetValue value={news.score} className="justify-start" />
                    </span>
                    {trend.points.length > 1 && (
                      <span className="inline-flex items-center gap-2">
                        <span className="text-xs text-fg-subtle">{TREND_DAYS} hari</span>
                        <Sparkline
                          values={trend.points.map((p) => p.value)}
                          label={`${trend.label ?? "Score Narasi harian"}: ${trend.points.map((p) => `${fmtDate(p.day, "d MMM")} ${fmtSigned(p.value)}`).join(", ")}`}
                          className="text-[var(--chart-1)]"
                        />
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <EmptyState
                  description={program.newsVerdict ? "Vonis ada, rincian persentase sentimen berita belum." : undefined}
                />
              )}
              {linked && labelled && (
                <div className="mt-5 border-t border-line pt-4">
                  <h3 className="mb-2 font-display text-sm font-extrabold text-fg">
                    Artikel berlabel pipeline · {fmtDate(date, "d MMM")}
                  </h3>
                  {labelled.kind === "ok" && linked.proPct !== null && linked.kontraPct !== null ? (
                    <>
                      <StackedBar
                        label="Artikel berlabel pipeline"
                        segments={[
                          { key: "pro", label: "Pro", value: linked.proPct, color: "var(--positive)" },
                          {
                            key: "neu",
                            label: "Netral",
                            value: Math.max(0, 100 - linked.proPct - linked.kontraPct),
                            color: "var(--neutral)",
                          },
                          { key: "kontra", label: "Kontra", value: linked.kontraPct, color: "var(--negative)" },
                        ]}
                      />
                      {linked.labelled !== null && (
                        <p className="meta mt-2">n = {fmtNumber(linked.labelled)} artikel berlabel · isu terkait</p>
                      )}
                    </>
                  ) : (
                    <SmallSample reading={labelled} note={null} />
                  )}
                </div>
              )}
            </Card>
          </div>

          <div className="mb-10 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <section aria-labelledby="pg-sub">
              <h2 id="pg-sub" className="mb-4 font-display text-md font-black text-fg">
                Subtopik yang dibicarakan
              </h2>
              {subtopics.length ? (
                <ul className="divide-y divide-line rounded-[var(--radius-md)] border border-line bg-surface">
                  {subtopics.map((s) => (
                    <li key={s.label} className="flex items-center justify-between gap-3 px-4 py-3">
                      <span className="text-fg">{s.label}</span>
                      {s.sentiment ? <SentimentChip sentiment={s.sentiment} /> : <Chip>—</Chip>}
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState />
              )}
            </section>

            <Card
              tone="cream"
              as="aside"
              title="Percakapan teratas"
              description="Kutipan diringkas; identitas warga tidak ditampilkan"
              headingLevel={2}
            >
              {program.topCommentParaphrase ? (
                <figure className="flex gap-3">
                  <MessageSquareQuote aria-hidden className="mt-0.5 size-5 shrink-0 text-gold-fg" />
                  <blockquote className="text-base text-fg">{program.topCommentParaphrase}</blockquote>
                </figure>
              ) : (
                <EmptyState />
              )}
              <ProvenanceNote provenance={program.provenance} className="mt-4" />
            </Card>
          </div>

          <section aria-labelledby="pg-rec">
            <h2 id="pg-rec" className="mb-4 font-display text-md font-black text-fg">
              Rekomendasi
            </h2>
            {recDate !== progDate && <FallbackNote from={recDate} date={date} className="mb-3" />}
            <Recommendations rows={recs} />
          </section>
        </>
      )}
    </>
  );
}

/** Why a pro/kontra split is not shown: "sampel <10, tidak disimpulkan" (with n when known), else not measured. */
function SmallSample({ reading, note }: { reading: SplitReading; note: string | null }) {
  if (reading.kind !== "small") return <EmptyState description={note ? `Belum terukur: ${note}.` : undefined} />;
  return (
    <p className="rounded-[var(--radius-md)] border border-dashed border-line-strong px-4 py-3 text-sm text-fg-muted">
      <span className="font-semibold text-fg">
        {reading.n !== null ? `Sampel ${fmtNumber(reading.n)} (<${MIN_SAMPLE})` : "Sampel terlalu kecil"}, tidak disimpulkan.
      </span>
      {note && <span className="block text-fg-subtle">Catatan brief: {note}.</span>}
    </p>
  );
}
