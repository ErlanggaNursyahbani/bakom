import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { BarList, InterimSentimentInfo, KPI, KPIRow, SectionPanel } from "@/components/ui";
import { netTone } from "@/components/people/model";
import { StatementTimeline } from "@/components/people/StatementTimeline";
import { cn } from "@/lib/cn";
import { fmtDate, fmtDateTime, fmtNumber, fmtSigned } from "@/lib/format";
// Copy of components/presiden/PersonPanels.tsx for the OLR build: the original imports a constant from a
// server-only module, so it cannot load in a client page.
const MENTION_SENTIMENT_DAYS = 7; // = lib/queries/live MENTION_SENTIMENT_DAYS
import type { PersonWatch } from "@/lib/queries/presiden";
import { MIN_LABELLED } from "@/components/presiden/model";

const NET_TONE = { positive: "positive", negative: "alert", neutral: "default" } as const;

const isHttp = (u: string | null): u is string => !!u && /^https?:\/\//i.test(u);

/** The four headline numbers of one person. `compact` = 2×2 (Bandingkan column). */
export function PersonKpis({ p, officialArticles, spanLabel, compact }: { p: PersonWatch; officialArticles: number; spanLabel: string; compact?: boolean }) {
  const s = p.sentiment;
  const kpis = (
    <>
      <KPI
        label="Volume berita"
        value={p.mentions}
        unit="berita"
        tone="blue"
        hint={
          p.prevMentions === null
            ? "Periode sebelumnya belum terekam pipeline"
            : `${fmtSigned(p.mentions - p.prevMentions, { digits: 0 })} vs ${fmtNumber(p.prevMentions)} di periode sebelumnya (durasi sama)`
        }
      />
      <KPI
        label="Net sentimen berita"
        value={s ? fmtSigned(s.value, { digits: 0 }) : null}
        tone={NET_TONE[netTone(s?.value ?? null)]}
        adornment={s?.source === "sementara" ? <InterimSentimentInfo /> : undefined}
        hint={
          !s
            ? "Belum ada berita berlabel"
            : s.source === "kurasi"
              ? `Kurasi edisi ${fmtDate(s.edition, "d MMM")}${s.n ? ` · ${fmtNumber(s.n)} berita` : ""}`
              : `${s.source === "jev" ? "Label Jev" : "Label sementara"} · ${fmtNumber(s.n)} berita, ${MENTION_SENTIMENT_DAYS} hari`
        }
      />
      <KPI
        label="Share of voice"
        value={p.share}
        unit="%"
        digits={1}
        tone="accent"
        hint={`dari ${fmtNumber(officialArticles)} berita yang menyebut pejabat`}
      />
      <KPI label="Pernyataan terdokumentasi" value={p.statements.length} hint={`Register · ${spanLabel}`} />
    </>
  );
  // Bandingkan: a fixed 2×2 per person column (KPIRow goes to one row from 1024px).
  return compact ? <div className="grid grid-cols-2 gap-3 md:gap-4">{kpis}</div> : <KPIRow>{kpis}</KPIRow>;
}

/** Issues tagged on the person's articles. */
export function IssuesPanel({ p, query, headingLevel = 2 }: { p: PersonWatch; query: string; headingLevel?: 2 | 3 }) {
  return (
    <SectionPanel
      title={`Isu yang menyebut ${p.role}`}
      description={`Isu yang ditandai pada berita yang menyebut namanya, dalam rentang terpilih; net sentimen per isu bila minimal ${MIN_LABELLED} berita berlabel`}
      headingLevel={headingLevel}
    >
      {p.issues.length ? (
        <BarList
          label={`Isu teratas ${p.role}`}
          items={p.issues.map((i) => ({
            key: i.key,
            label: i.label,
            value: i.articles,
            display: `${fmtNumber(i.articles)} berita${i.net === null ? "" : ` · net ${fmtSigned(i.net, { digits: 0 })}`}`,
            href: `/isu/${encodeURIComponent(i.key)}${query}`,
          }))}
        />
      ) : (
        <p className="text-sm text-fg-subtle">Belum ada berita yang menyebutnya dan ditandai ke isu.</p>
      )}
    </SectionPanel>
  );
}

/** Newest headlines naming the person. */
export function NewsPanel({ p, headingLevel = 2 }: { p: PersonWatch; headingLevel?: 2 | 3 }) {
  return (
    <SectionPanel title="Berita terbaru" description={`Judul terbaru yang menyebut ${p.name}`} headingLevel={headingLevel}>
      {p.latest.length ? (
        <ol className="divide-y divide-line">
          {p.latest.map((a) => {
            const body = (
              <>
                <span className="block font-semibold text-pretty text-fg">{a.title}</span>
                <span className="meta mt-1 block normal-case">
                  {[a.outlet, fmtDateTime(a.publishedAt)].filter(Boolean).join(" · ")}
                </span>
              </>
            );
            return (
              <li key={a.id} className="py-2.5 first:pt-0 last:pb-0">
                {isHttp(a.url) ? (
                  <a
                    href={a.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(
                      "group flex items-start gap-3 rounded-[var(--radius-sm)] text-sm",
                      "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    )}
                  >
                    <span className="min-w-0 flex-1 group-hover:[&>span:first-child]:text-accent-fg">{body}</span>
                    <ExternalLink aria-hidden className="mt-0.5 size-4 shrink-0 text-fg-subtle group-hover:text-accent-fg" />
                    <span className="sr-only">(tab baru)</span>
                  </a>
                ) : (
                  <div className="text-sm">{body}</div>
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-sm text-fg-subtle">Belum ada berita yang menyebutnya dalam rentang ini.</p>
      )}
    </SectionPanel>
  );
}

/** The person's register statements in the span. */
export function StatementsPanel({ p, query, headingLevel = 2 }: { p: PersonWatch; query: string; headingLevel?: 2 | 3 }) {
  return (
    <SectionPanel
      title={`Pernyataan terdokumentasi · ${p.role}`}
      description="Register pernyataan kurasi, dengan keselarasan terhadap pesan pusat"
      headingLevel={headingLevel}
      actions={
        <Link href={`/kl/${p.slug}${query}`} className="text-sm font-semibold text-accent-fg underline-offset-4 hover:underline">
          Profil di K/L Watch
        </Link>
      }
    >
      {p.statements.length ? (
        <StatementTimeline statements={p.statements} />
      ) : (
        <p className="text-sm text-fg-subtle">
          Belum ada pernyataan {p.role} di register untuk rentang ini.
          {p.lastStatementDate && ` Terakhir tercatat ${fmtDate(p.lastStatementDate)}.`}
        </p>
      )}
    </SectionPanel>
  );
}
