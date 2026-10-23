import type { ReactNode } from "react";
import { BarList, Card, EmptyState, InterimSentimentInfo, SectionLegend, SourcePending, Tabs } from "@/components/ui";
import type { SearchRecord } from "@/components/people/url";
import { fmtNumber } from "@/lib/format";
import { fmtWindow, type LiveWindow } from "@/lib/live";
import type { OutletVolume } from "@/lib/queries/live";
import type { Evidence } from "@/lib/queries/media-topic";
import { Chronology } from "./Chronology";
import { EvidenceWall } from "./EvidenceWall";
import { IssueSentiment, SENTIMENT_NOTE } from "./IssueSentiment";
import type { ChronologyRow, SentimentShare, SocialWatch as SocialWatchData } from "./model";
import { SocialWatch } from "./SocialWatch";
import { CHRONO_DEFAULT, CHRONO_WINDOWS, EVIDENCE_FILTERS, TREND_COLORS, type EvidenceFilter } from "./topic";
import { TopicTrend } from "./TopicTrend";

const WALL_EMPTY: Record<EvidenceFilter, string> = {
  semua: "Belum ada berita yang cocok dengan isu terpantau.",
  berita: "Belum ada berita media yang cocok dengan isu terpantau.",
  portal: "Belum ada rilis portal resmi pemerintah yang cocok dengan isu terpantau.",
  pro: "Belum ada berita bernada positif pada isu terpantau.",
  kontra: "Belum ada berita bernada negatif pada isu terpantau.",
};

/**
 * The pipeline half of /media (old COMINT Media & Social Watch): evidence wall with filter chips (?bukti=), news
 * sentiment per issue (interim labels), social media (Apify posts, or SourcePending while there are none), volume
 * per outlet, topic chronology with its window chips (?kronologi=, day mode) and top-5 trend, then `children`
 * (Analyze Topic).
 * `win` = the edition (or range) window of the wall, social posts and outlet volume; sentiment covers `weekLabel`,
 * the chronology `chronoLabel`.
 */
export function PipelineSections({
  win,
  weekLabel,
  volume,
  evidence,
  evidenceFilter,
  sentiment,
  days,
  chronology,
  chronoLabel,
  chronoWindows,
  partialDay,
  keep,
  labelsInterim,
  social,
  children,
}: {
  win: LiveWindow;
  weekLabel: string;
  volume: OutletVolume;
  evidence: Evidence;
  evidenceFilter: EvidenceFilter;
  sentiment: SentimentShare[];
  days: string[];
  chronology: ChronologyRow[];
  chronoLabel: string;
  /** Show the 2/3/5/7/10-day window chips (day mode; a range sets its own days). */
  chronoWindows: boolean;
  partialDay: string | null;
  keep: SearchRecord;
  children?: ReactNode;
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
              Berita terbaru yang cocok dengan isu terpantau, paling banyak dua per isu; klik judul untuk membuka
              sumbernya
            </p>
          </div>
          <p className="meta">Pipeline · {fmtWindow(win)}</p>
        </header>
        <Tabs
          variant="segmented"
          param="bukti"
          label="Saring dinding bukti"
          className="mb-4"
          tabs={EVIDENCE_FILTERS.map((f) => ({ value: f.value, label: f.label, count: evidence.counts[f.value] }))}
        />
        <EvidenceWall
          items={evidence.items}
          keep={keep}
          empty={WALL_EMPTY[evidenceFilter]}
          portalChip={evidenceFilter !== "portal"}
        />
        <p className="mt-3 text-xs text-fg-subtle">
          Nada dari label sentimen artikel. Portal resmi: situs kementerian, pemerintah daerah, lembaga, InfoPublik,
          Polri/TNI, atau domain go.id.
        </p>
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
        description={`Artikel per isu per hari berita (07.00–07.00 WIB), ${chronoLabel}`}
        actions={
          chronoWindows ? (
            <Tabs
              variant="segmented"
              param="kronologi"
              label="Jendela kronologi"
              defaultValue={String(CHRONO_DEFAULT)}
              tabs={CHRONO_WINDOWS.map((n) => ({ value: String(n), label: `${n} hari` }))}
            />
          ) : undefined
        }
        className="min-w-0"
      >
        <Chronology days={days} rows={chronology} keep={keep} partialDay={partialDay} />
        {chronology.length > 0 && (
          <>
            <p className="mt-3 text-xs text-fg-subtle">
              Arah: hari berita terakhir yang lengkap dibanding hari sebelumnya; naik di atas +15 %, turun di bawah
              −15 %.
              {partialDay && " * hari berjalan, angkanya masih bertambah."}
            </p>
            <h3 className="mt-6 mb-2 font-display text-base font-extrabold text-fg">Tren 5 topik terbesar</h3>
            <SectionLegend
              className="mb-3"
              items={chronology.slice(0, TREND_COLORS.length).map((r, i) => ({
                label: r.label,
                color: TREND_COLORS[i],
                shape: "line" as const,
              }))}
            />
            <TopicTrend
              days={days}
              rows={chronology}
              partialDay={partialDay}
              summary={`Artikel per hari untuk ${Math.min(chronology.length, TREND_COLORS.length)} isu terbesar, ${chronoLabel}: ${chronology
                .slice(0, TREND_COLORS.length)
                .map((r) => `${r.label} ${fmtNumber(r.total)} artikel`)
                .join("; ")}.`}
            />
          </>
        )}
      </Card>
      {children}
    </>
  );
}
