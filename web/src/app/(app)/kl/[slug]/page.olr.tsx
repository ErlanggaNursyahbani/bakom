"use client";

import { useParams, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { BlufCard, ButtonLink, Chip, EmptyState, FallbackNote, InterimSentimentNote, KPI, KPIRow, Reveal, SectionPanel } from "@/components/ui";
import { pickAvatar } from "@/components/ui/Avatar";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { ProfilePortrait } from "@/components/people/ProfilePortrait";
import { SentimentByScope } from "@/components/people/SentimentByScope";
import { StatementTimeline } from "@/components/people/StatementTimeline";
import { countAlignments, groupLabel, notAligned, officialTakeaway, pickMeasure } from "@/components/people/model";
import { useOlr, useOlrAuditView } from "@/lib/olr/client/useOlr";
import { olrApi } from "@/lib/olr/paths";
import type { OlrKlProfile, OlrKlProfilePage } from "@/lib/olr/types";
import { rangeQuery } from "@/lib/range";

// OLR build: an official's profile rendered in the browser from one GET /api/olr/kl/profile call (audited there).
// Same sections as (app)/kl/[slug]/page.tsx.

function Profile({ p, back }: { p: OlrKlProfilePage; back: string }) {
  const { official, sentiment, date, stDate } = p;
  const counts = countAlignments(official.statements);
  const news = pickMeasure(sentiment, "netNews");
  const comments = pickMeasure(sentiment, "netComments");
  const portrait = pickAvatar(official).kind === "initials" ? null : <ProfilePortrait name={official.name} images={official} />;
  const belum = notAligned(counts);

  return (
    <div className="space-y-6 md:space-y-8">
      <div>
        <ButtonLink href={back} variant="ghost" size="sm" icon={<ArrowLeft aria-hidden className="size-4" />} className="-ml-3">
          K/L Watch
        </ButtonLink>
      </div>

      <div className={portrait ? "grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:gap-6" : undefined}>
        <div className="min-w-0 space-y-4">
          <BlufCard
            eyebrow={[official.position, official.institutionName ?? official.institutionAbbr].filter(Boolean).join(" · ")}
            chips={<Chip>{groupLabel(official.group)}</Chip>}
            title={officialTakeaway(official.name, counts, comments, news)}
            meta={p.meta}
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

      <div className={sentiment.length ? "grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]" : "grid gap-4"}>
        {sentiment.length > 0 && (
          <SectionPanel as="aside" title="Sentimen per cakupan" className="lg:col-start-2 lg:row-start-1 lg:self-start">
            {p.interim && <InterimSentimentNote className="mb-3" />}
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

export default function KlProfilePage() {
  const { slug } = useParams<{ slug: string }>();
  const sp = useSearchParams();
  const q = useOlr<OlrKlProfile>(olrApi.klProfile(slug, sp));
  // kl/[slug]/page.tsx: auditView(`/kl/${slug}`, { d }) on every render.
  const cur = q.isStale ? undefined : (q.data?.page as OlrKlProfilePage | null | undefined);
  useOlrAuditView(cur ? `/kl/${cur.official.slug}` : null, { d: cur?.date ?? null }, sp.toString());
  if (q.data === undefined) return q.error ? <EmptyState title="Gagal memuat data" description={q.error} /> : <PageSkeleton />;
  const page = q.data.page as OlrKlProfilePage | null;
  return (
    <div>
      {page ? <Profile p={page} back={`/kl${rangeQuery(sp)}`} /> : <EmptyState description="Belum ada edisi yang dimuat." />}
    </div>
  );
}
