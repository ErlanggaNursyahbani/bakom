import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Avatar, AvatarCredit, ButtonLink, Chip, EmptyState, FallbackNote, KPI, KPIRow, PageHeader } from "@/components/ui";
import { SentimentByScope } from "@/components/people/SentimentByScope";
import { StatementTimeline } from "@/components/people/StatementTimeline";
import { countAlignments, groupLabel, notAligned, officialTakeaway, pickMeasure } from "@/components/people/model";
import { rangeQuery } from "@/lib/range";
import { auditView } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import type { Params, SearchParams } from "@/lib/page";
import { latestEditionWith } from "@/lib/queries/editions";
import { getOfficial } from "@/lib/queries/people";
import { resolvePageRange } from "@/lib/queries/range";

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

  const counts = countAlignments(official.statements);
  const news = pickMeasure(official.sentiment, "netNews");
  const comments = pickMeasure(official.sentiment, "netComments");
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
        description={
          <>
            Profil {official.name} · edisi {fmtDate(date)}
            <AvatarCredit images={official} className="mt-1 block w-fit" />
          </>
        }
        leading={<Avatar name={official.name} images={official} size={64} />}
      />

      <FallbackNote from={stDate} date={date} className="mb-4" />
      <KPIRow className="mb-10 lg:grid-cols-2 lg:max-w-2xl">
        <KPI label="Pernyataan terpetakan" value={counts.total} />
        <KPI label="Belum sejalan" value={counts.total ? notAligned(counts) : null} hint="perlu diselaraskan + menekan" />
      </KPIRow>

      {/* Sentiment backs the headline, so it comes first on narrow screens; from lg it is the side column. */}
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <aside aria-labelledby="sent-h" className="min-w-0 lg:col-start-2 lg:row-start-1">
          <h2 id="sent-h" className="mb-4 text-lg font-bold text-fg">
            Sentimen per cakupan
          </h2>
          <SentimentByScope rows={official.sentiment} />
        </aside>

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
