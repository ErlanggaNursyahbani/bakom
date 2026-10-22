import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { EmptyState } from "@/components/ui";
import { withParams, type SearchRecord } from "@/components/people/url";
import { fmtDate } from "@/lib/format";
import type { LiveIssueGroup } from "@/lib/queries/live";
import { safeUrl } from "./model";

/**
 * Evidence wall (old COMINT "Evidence wall · unggahan & berita", news part only): the newest pipeline articles of
 * the busiest issues as a grid of cards, newest first. Each card names its outlet, time and issue.
 */
export function EvidenceWall({ groups, keep, limit = 12 }: { groups: LiveIssueGroup[]; keep: SearchRecord; limit?: number }) {
  const items = groups
    .flatMap((g) => g.articles.map((a) => ({ ...a, issueKey: g.key, issueLabel: g.label })))
    .sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0) || b.id - a.id)
    .slice(0, limit);
  if (items.length === 0) return <EmptyState className="py-6" description="Belum ada berita yang cocok dengan isu terpantau." />;
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {items.map((a) => {
        const href = safeUrl(a.url);
        return (
          <li
            key={a.id}
            className="flex min-w-0 flex-col gap-3 max-sm:[&:nth-child(n+7)]:hidden rounded-[var(--radius-lg)] bg-panel border border-line p-4 shadow-1 transition-colors duration-[var(--dur-fast)] hover:border-accent-line"
          >
            <p className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm">
              <span className="truncate font-display font-extrabold text-fg">{a.outlet ?? "Media tidak tercatat"}</span>
              <time className="num text-xs text-fg-subtle" dateTime={a.publishedAt?.toISOString()}>
                {fmtDate(a.publishedAt, "d MMM, HH.mm")}
              </time>
            </p>
            <h3 className="line-clamp-3 text-base leading-snug font-bold text-fg">
              {href ? (
                <a href={href} target="_blank" rel="noopener noreferrer" className="hover:underline hover:underline-offset-4">
                  {a.title}
                  <ExternalLink aria-hidden className="ml-1 inline size-3.5 align-baseline text-fg-subtle" />
                  <span className="sr-only"> (tautan eksternal, tab baru)</span>
                </a>
              ) : (
                a.title
              )}
            </h3>
            <Link
              href={withParams(`/isu/${encodeURIComponent(a.issueKey)}`, keep)}
              className="mt-auto inline-flex min-h-8 w-fit items-center rounded-full bg-accent-soft px-2.5 text-xs font-extrabold text-accent-fg hover:bg-accent/25"
            >
              {a.issueLabel}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
