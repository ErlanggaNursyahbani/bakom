import { ExternalLink } from "lucide-react";
import { Chip, EmptyState, SentimentChip } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { ProvenanceNote } from "@/components/people/bits";
import { bulletList, isArticleSentiment, safeUrl, type ArticleRow } from "./model";

/** Key articles: title (source link) -> outlet/date/sentiment -> bullets -> provenance. Layer 3 evidence. */
export function KeyArticles({ articles, empty }: { articles: ArticleRow[]; empty?: string }) {
  if (articles.length === 0) return <EmptyState description={empty ?? "Belum ada artikel kunci untuk pilihan ini."} />;
  return (
    <ul className="divide-y divide-line rounded-[var(--radius-md)] border border-line bg-surface">
      {articles.map((a) => {
        const href = safeUrl(a.url);
        const bullets = bulletList(a.bullets);
        return (
          <li key={a.id} className="space-y-2 p-4 md:p-5">
            <div className="flex flex-wrap items-center gap-2 text-sm text-fg-subtle">
              {isArticleSentiment(a.sentiment) ? <SentimentChip sentiment={a.sentiment} /> : <Chip>Sentimen belum ada data</Chip>}
              <span className="font-semibold text-fg-muted">{a.outlet ?? "Media tidak tercatat"}</span>
              <span aria-hidden>·</span>
              <time className="num" dateTime={a.publishedAt?.toISOString()}>
                {fmtDate(a.publishedAt)}
              </time>
              {a.category && (
                <>
                  <span aria-hidden>·</span>
                  <span>{a.category}</span>
                </>
              )}
            </div>
            <h3 className="text-base font-bold text-fg">
              {href ? (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline decoration-line-strong underline-offset-4 hover:decoration-fg"
                >
                  {a.title}
                  <ExternalLink aria-hidden className="ml-1 inline size-3.5 align-baseline text-fg-subtle" />
                  <span className="sr-only"> (tautan eksternal, tab baru)</span>
                </a>
              ) : (
                a.title
              )}
            </h3>
            {bullets.length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-sm text-fg-muted marker:text-fg-subtle">
                {bullets.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-center gap-3">
              {!href && <span className="text-xs text-fg-subtle">Tautan belum ada data.</span>}
              <ProvenanceNote provenance={a.provenance} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
