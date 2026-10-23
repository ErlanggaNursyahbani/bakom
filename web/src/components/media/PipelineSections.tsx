import { BarList, Card, EmptyState, InterimSentimentInfo, SectionLegend, SourcePending } from "@/components/ui";
import type { SearchRecord } from "@/components/people/url";
import { fmtNumber } from "@/lib/format";
import { fmtWindow, type LiveWindow } from "@/lib/live";
import type { LiveIssueGroup, OutletVolume } from "@/lib/queries/live";
import { Chronology } from "./Chronology";
import { EvidenceWall } from "./EvidenceWall";
import { IssueSentiment, SENTIMENT_NOTE } from "./IssueSentiment";
import type { ChronologyRow, SentimentShare, SocialWatch as SocialWatchData } from "./model";
import { SocialWatch } from "./SocialWatch";

/**
 * The pipeline half of /media (old COMINT Media & Social Watch): evidence wall of the newest articles, news
 * sentiment per issue (interim labels), social media (Apify posts, or SourcePending while there are none), volume
 * per outlet, topic chronology.
 * `win` = the edition (or range) window of the wall, social posts and outlet volume; sentiment and chronology cover `weekLabel`.
 */
export function PipelineSections({
  win,
  weekLabel,
  volume,
  groups,
  sentiment,
  days,
  chronology,
  partialDay,
  keep,
  labelsInterim,
  social,
}: {
  win: LiveWindow;
  weekLabel: string;
  volume: OutletVolume;
  groups: LiveIssueGroup[];
  sentiment: SentimentShare[];
  days: string[];
  chronology: ChronologyRow[];
  partialDay: string | null;
  keep: SearchRecord;
  /** Some sentiment labels in view are not Jev's (interim one-shot or keyword stub). */
  labelsInterim: boolean;
  social: SocialWatchData;
}) {
  return (
    <>
      <section aria-labelledby="wall-h" className="min-w-0">
        <header className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
          <div>
            <h2 id="wall-h" className="font-display text-md font-black text-fg">
              Dinding bukti · berita terbaru
            </h2>
            <p className="text-sm text-fg-subtle">
              Berita terbaru dari isu yang paling ramai; klik judul untuk membuka sumbernya
            </p>
          </div>
          <p className="meta">Pipeline · {fmtWindow(win)}</p>
        </header>
        <EvidenceWall groups={groups} keep={keep} />
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card
          title="Sentimen berita per isu"
          description={`Positif · netral · negatif, ${weekLabel}`}
          actions={labelsInterim ? <InterimSentimentInfo align="end" /> : undefined}
          meta={labelsInterim ? "Label sementara (Claude) · menunggu Jev" : "Label Jev (TypeSafe)"}
          className="min-w-0"
        >
          <SectionLegend
            className="mb-4"
            items={[
              { label: "Positif", color: "var(--positive)" },
              { label: "Netral", color: "var(--neutral-mark)" },
              { label: "Negatif", color: "var(--negative)" },
            ]}
          />
          <IssueSentiment rows={sentiment} keep={keep} />
          {sentiment.length > 0 && <p className="mt-4 text-xs text-fg-subtle">{SENTIMENT_NOTE}</p>}
        </Card>

        <div className="min-w-0 space-y-4">
          {social.total > 0 ? (
            <SocialWatch data={social} win={win} keep={keep} />
          ) : (
            <SourcePending
              what="Media sosial"
              note="X, TikTok, akun yang berpotensi menyerang dan unggahan viral tampil setelah sumber media sosial masuk ke sistem."
            />
          )}
          <Card title="Volume per media" description="Artikel per media dalam jendela edisi" headingLevel={3} className="min-w-0">
            {volume.total ? (
              <BarList
                label="Volume artikel per media"
                items={volume.outlets.map((o) => ({
                  key: o.outlet,
                  label: o.outlet,
                  value: o.articles,
                }))}
              />
            ) : (
              <EmptyState className="py-6" description="Belum ada berita pipeline pada jendela edisi ini." />
            )}
            {volume.total > 0 && (
              <p className="meta mt-3">
                {fmtNumber(volume.total)} artikel · {fmtNumber(volume.tagged)} terkait isu
              </p>
            )}
          </Card>
        </div>
      </div>

      <Card
        title="Kronologi topik berita"
        description={`Artikel per isu per hari berita (07.00–07.00 WIB), ${weekLabel}`}
        meta={partialDay && chronology.length ? "* hari berjalan, angkanya masih bertambah" : undefined}
        className="min-w-0"
      >
        <Chronology days={days} rows={chronology} keep={keep} partialDay={partialDay} />
      </Card>
    </>
  );
}
