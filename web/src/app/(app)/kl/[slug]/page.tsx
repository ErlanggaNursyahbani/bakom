import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import {
  BlufCard,
  ButtonLink,
  Chip,
  EmptyState,
  FallbackNote,
  InterimSentimentNote,
  KPI,
  KPIRow,
  Reveal,
  SectionPanel,
} from "@/components/ui";
import { ProfilePortrait } from "@/components/people/ProfilePortrait";
import { pickAvatar } from "@/components/ui/Avatar";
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

export default async function KlProfilePage({ params, searchParams }: { params: Params<"slug">; searchParams: SearchParams }) {
  const user = await requireUser();
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  // A day, or the last day of the chooser's range (the profile is per edition; sections fall back below).
  const date = (await resolvePageRange(sp))?.span.to;
  if (!date) return <EmptyState description="Belum ada edisi yang dimuat." />;

  const [stDate, sentDate] = await Promise.all([latestEditionWith("statements", date), latestEditionWith("official_sentiment", date)]);
  const official = await getOfficial(stDate ?? date, decodeURIComponent(slug), sentDate ?? date);
  if (!official) notFound();
  await auditView(user.id, `/kl/${official.slug}`, { d: date });

  // No curated sentiment for this official: fall back to the interim-labelled pipeline news that names them.
  const live = official.sentiment.length ? null : await officialNewsSentiment(official.name, date);
  const sentiment: SentimentRow[] = live
    ? [
        {
          scope: "berita_7_hari",
          netNews: live.net,
          netComments: null,
          netCommentsLikeWeighted: null,
          n: live.n,
          note: `Dari berita pipeline ${MENTION_SENTIMENT_DAYS} hari terakhir yang menyebut ${official.name}.`,
          provenance: null,
        },
      ]
    : official.sentiment;

  const counts = countAlignments(official.statements);
  const news = pickMeasure(sentiment, "netNews");
  const comments = pickMeasure(sentiment, "netComments");
  // Back keeps the chooser's selection (a range too); without one it is the latest edition, as before.
  const back = `/kl${rangeQuery(sp)}`;

  // ProfilePortrait renders nothing for initials only; then the BLUF takes the full width.
  const portrait = pickAvatar(official).kind === "initials" ? null : <ProfilePortrait name={official.name} images={official} />;
  const belum = notAligned(counts);

  return (
    <div className="space-y-6 md:space-y-8">
      <div>
        <ButtonLink href={back} variant="ghost" size="sm" icon={<ArrowLeft aria-hidden className="size-4" />} className="-ml-3">
          K/L Watch
        </ButtonLink>
      </div>

      {/* Portrait beside the BLUF + numbers from md, on top (centred) below md. */}
      <div className={portrait ? "grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:gap-6" : undefined}>
        <div className="min-w-0 space-y-4">
          <BlufCard
            eyebrow={[official.position, official.institutionName ?? official.institutionAbbr].filter(Boolean).join(" · ")}
            chips={<Chip>{groupLabel(official.group)}</Chip>}
            title={officialTakeaway(official.name, counts, comments, news)}
            meta={`Profil ${official.name} · ${editionLabel(date, await getRunning())}`}
          />
          <FallbackNote from={stDate} date={date} />
          <Reveal>
            <KPIRow className={portrait ? undefined : "lg:max-w-2xl"}>
              <KPI label="Pernyataan terpetakan" value={counts.total} tone="accent" />
              <KPI
                label="Belum sejalan"
                value={counts.total ? belum : null}
                tone={counts.menekan > 0 ? "alert" : belum > 0 ? "gold" : "default"}
                hint="perlu diselaraskan + menekan"
              />
            </KPIRow>
          </Reveal>
        </div>
        {portrait && <div className="order-first justify-self-center md:order-none md:justify-self-end">{portrait}</div>}
      </div>

      {/* Sentiment backs the headline, so it comes first on narrow screens; from lg it is the side column. */}
      {/* No sentiment at all (curated or live): no empty side panel, the timeline takes the full width. */}
      <div className={sentiment.length ? "grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]" : "grid gap-4"}>
        {sentiment.length > 0 && (
          <SectionPanel as="aside" title="Sentimen per cakupan" className="lg:col-start-2 lg:row-start-1 lg:self-start">
            {live?.interim && <InterimSentimentNote className="mb-3" />}
            <SentimentByScope rows={sentiment} />
          </SectionPanel>
        )}

        <SectionPanel title="Linimasa pernyataan" className="lg:col-start-1 lg:row-start-1">
          <StatementTimeline statements={official.statements} />
        </SectionPanel>
      </div>
    </div>
  );
}
