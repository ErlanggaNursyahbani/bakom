import Link from "next/link";
import { BadgeCheck, ExternalLink } from "lucide-react";
import { BarList, Card } from "@/components/ui";
import { withParams, type SearchRecord } from "@/components/people/url";
import { fmtDate, fmtNumber } from "@/lib/format";
import { fmtWindow, type LiveWindow } from "@/lib/live";
import { platformLabel, type SocialWatch as SocialWatchData } from "./model";

/**
 * Social media part of /media (old COMINT "Media sosial"): posts per platform and the most engaged posts of the
 * window from the Apify connector (X, Facebook Pages, YouTube, Threads, TikTok, Instagram). Citizens show as "Akun warga": handles are never stored.
 */
export function SocialWatch({ data, win, keep }: { data: SocialWatchData; win: LiveWindow; keep: SearchRecord }) {
  return (
    <Card
      title="Media sosial"
      description="Unggahan publik X, Facebook, YouTube, Threads, TikTok dan Instagram dalam jendela edisi"
      meta={`Apify · ${fmtWindow(win)}`}
      headingLevel={3}
      className="min-w-0"
    >
      <BarList
        label="Unggahan per platform"
        items={data.platforms.map((p) => ({
          key: p.platform,
          label: platformLabel(p.platform),
          value: p.posts,
          sublabel: `${fmtNumber(p.tagged)} terkait isu`,
        }))}
      />
      <h4 className="mt-5 mb-2 text-sm font-extrabold text-fg">Unggahan paling ramai</h4>
      <ol className="divide-y divide-line">
        {data.top.map((p) => (
          <li key={p.id} className="min-w-0 py-3 first:pt-0">
            <p className="flex min-w-0 flex-wrap items-center gap-x-2 text-xs text-fg-subtle">
              <span className="font-extrabold text-fg-muted">{platformLabel(p.platform)}</span>
              <span className="inline-flex min-w-0 items-center gap-1 truncate">
                {p.author}
                {p.verified && <BadgeCheck aria-label="terverifikasi" className="size-3.5 shrink-0 text-accent" />}
              </span>
              <time className="num" dateTime={p.publishedAt?.toISOString()}>
                {fmtDate(p.publishedAt, "d MMM, HH.mm")}
              </time>
            </p>
            <p className="mt-1 line-clamp-2 text-sm text-fg">
              {p.url ? (
                <a href={p.url} target="_blank" rel="noopener noreferrer" className="hover:underline hover:underline-offset-4">
                  {p.text || "(tanpa teks)"}
                  <ExternalLink aria-hidden className="ml-1 inline size-3 align-baseline text-fg-subtle" />
                  <span className="sr-only"> (tautan eksternal, tab baru)</span>
                </a>
              ) : (
                p.text || "(tanpa teks)"
              )}
            </p>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-subtle">
              <span className="num">{fmtNumber(p.engagement)} interaksi</span>
              {p.views !== null && <span className="num">{fmtNumber(p.views)} tayangan</span>}
              {p.issueKey && (
                <Link
                  href={withParams(`/isu/${encodeURIComponent(p.issueKey)}`, keep)}
                  className="inline-flex min-h-8 items-center rounded-full bg-accent-soft px-2.5 font-extrabold text-accent-fg hover:bg-accent/25"
                >
                  {p.issueLabel}
                </Link>
              )}
            </p>
          </li>
        ))}
      </ol>
      <p className="meta mt-3">
        {fmtNumber(data.total)} unggahan · {fmtNumber(data.tagged)} terkait isu · akun warga disamarkan (UU PDP)
      </p>
    </Card>
  );
}
