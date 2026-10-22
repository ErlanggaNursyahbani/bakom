import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { BarList, Card, EmptyState, PendingSentiment } from "@/components/ui";
import { ArticleList } from "@/components/issues/IssueEvidence";
import { issueHref } from "@/components/issues/model";
import { fmtNumber } from "@/lib/format";
import { fmtWindow, type LiveWindow } from "@/lib/live";
import type { LiveIssueGroup, OutletVolume } from "@/lib/queries/live";

/**
 * Live layer of /media: the selected edition's pipeline articles, as volume per outlet and the newest
 * stories per issue. Sentiment is left out until the Jev labels replace the pipeline's stub labels.
 */
export function LiveSection({
  volume,
  groups,
  win,
  date,
  className,
}: {
  volume: OutletVolume;
  groups: LiveIssueGroup[];
  win: LiveWindow;
  date: string;
  className?: string;
}) {
  return (
    <section aria-labelledby="live-h" className={className}>
      <header className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div>
          <h2 id="live-h" className="text-md font-bold text-fg">
            Berita hari ini
          </h2>
          <p className="meta mt-1">
            Pipeline · {fmtWindow(win)} · {fmtNumber(volume.total)} artikel, {fmtNumber(volume.tagged)} terkait isu
          </p>
        </div>
        <p className="flex flex-wrap items-center gap-2 text-sm text-fg-subtle">
          <PendingSentiment>Sentimen menunggu label Jev</PendingSentiment>
        </p>
      </header>

      {volume.total === 0 ? (
        <EmptyState className="py-6" description="Belum ada berita pipeline pada jendela edisi ini." />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <Card title="Volume per media" description="Jumlah artikel per media" headingLevel={3} className="min-w-0 lg:self-start">
            <BarList
              label="Volume artikel per media"
              items={volume.outlets.map((o) => ({ key: o.outlet, label: o.outlet, value: o.articles }))}
            />
          </Card>

          <div className="min-w-0 space-y-6">
            {groups.length === 0 ? (
              <EmptyState className="py-6" description="Belum ada berita yang cocok dengan isu terpantau." />
            ) : (
              groups.map((g) => (
                <div key={g.key}>
                  <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
                    <h3 className="font-bold text-fg">{g.label}</h3>
                    <Link
                      href={issueHref(g.key, date)}
                      className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-fg-muted hover:text-fg"
                    >
                      <span className="num">{fmtNumber(g.total)}</span> berita
                      <ArrowRight aria-hidden className="size-4" />
                    </Link>
                  </div>
                  <ArticleList items={g.articles} />
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </section>
  );
}
