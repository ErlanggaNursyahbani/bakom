import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ButtonLink, Chip, EmptyState, FallbackNote, InterimSentimentNote, KPI, KPIRow, PageHeader } from "@/components/ui";
import { ProfilePortrait } from "@/components/people/ProfilePortrait";
import { SentimentByScope } from "@/components/people/SentimentByScope";
import { StatementTimeline } from "@/components/people/StatementTimeline";
import { countAlignments, groupLabel, notAligned, officialTakeaway, pickMeasure, type SentimentRow } from "@/components/people/model";
import { rangeQuery } from "@/lib/range";
import { auditView } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { getRunning } from "@/lib/edition";
import type { Params, SearchParams } from "@/lib/page";
import { latestEditionWith } from "@/lib/queries/editions";
import { MENTION_SENTIMENT_DAYS, officialNewsSentiment } from "@/lib/queries/live";
import { getOfficial } from "@/lib/queries/people";
import { resolvePageRange } from "@/lib/queries/range";
import { editionLabel } from "@/lib/running";

export default async function TokohSlugPage({ params, searchParams }: { params: Params<"slug">; searchParams: SearchParams }) {
  const user = await requireUser();
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  // A day, or the last day of the chooser's range (the profile is per edition; sections fall back below).
  const date = (await resolvePageRange(sp))?.span.to;
  if (!date) return <EmptyState description="Belum ada edisi yang dimuat." />;

  const [stDate, sentDate] = await Promise.all([
    latestEditionWith("statements", date),
    latestEditionWith("official_sentiment", date),
  ]);
  const official = await getOfficial(stDate ?? date, decodeURIComponent(slug), sentDate ?? date);
  if (!official) notFound();
  await auditView(user.id, `/tokoh/${official.slug}`, { d: date });

  // No curated sentiment for this official: fall back to the interim-labelled pipeline news that names them.
  const live = official.sentiment.length ? null : await officialNewsSentiment(official.name, date);
  const sentiment: SentimentRow[] = live
    ? [{
        scope: "berita_7_hari",
        netNews: live.net,
        netComments: null,
        netCommentsLikeWeighted: null,
        n: live.n,
        note: `Dari berita pipeline ${MENTION_SENTIMENT_DAYS} hari terakhir yang menyebut ${official.name}.`,
        provenance: null,
      }]
    : official.sentiment;

  const counts = countAlignments(official.statements);
  const news = pickMeasure(sentiment, "netNews");
  const comments = pickMeasure(sentiment, "netComments");
  // Back keeps the chooser's selection (a range too); without one it is the latest edition, as before.
  const back = `/tokoh${rangeQuery(sp)}`;

  return (
    <>
      <ButtonLink href={back} variant="ghost" size="sm" icon={<ArrowLeft aria-hidden className="size-4" />} className="mb-4 -ml-3">
        Tokoh & K/L
      </ButtonLink>

      <PageHeader
        eyebrow={[official.position, official.institutionName ?? official.institutionAbbr].filter(Boolean).join(" · ")}
        chips={<Chip>{groupLabel(official.group)}</Chip>}
        title={officialTakeaway(official.name, counts, comments, news)}
        description={`Profil ${official.name} · ${editionLabel(date, await getRunning())}`}
        figure={<ProfilePortrait name={official.name} images={official} />}
      />

      <FallbackNote from={stDate} date={date} className="mb-4" />
      <KPIRow className="mb-10 lg:grid-cols-2 lg:max-w-2xl">
        <KPI label="Pernyataan terpetakan" value={counts.total} />
        <KPI label="Belum sejalan" value={counts.total ? notAligned(counts) : null} hint="perlu diselaraskan + menekan" />
      </KPIRow>

      {/* Sentiment backs the headline, so it comes first on narrow screens; from lg it is the side column. */}
      {/* No sentiment at all (curated or live): no empty side panel, the timeline takes the full width. */}
      <div className={sentiment.length ? "grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]" : "grid gap-10"}>
        {sentiment.length > 0 && (
          <aside aria-labelledby="sent-h" className="min-w-0 lg:col-start-2 lg:row-start-1">
            <h2 id="sent-h" className="mb-4 text-lg font-bold text-fg">
              Sentimen per cakupan
            </h2>
            {live && <InterimSentimentNote className="mb-3" />}
            <SentimentByScope rows={sentiment} />
          </aside>
        )}

        <section aria-labelledby="tl-h" className="min-w-0 lg:col-start-1 lg:row-start-1">
          <h2 id="tl-h" className="mb-4 text-lg font-bold text-fg">
            Linimasa pernyataan
          </h2>
          <StatementTimeline statements={official.statements} />
        </section>
      </div>
    </>
  );
}
