import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight, ExternalLink } from "lucide-react";
import { AlignmentChip, Chip, SentimentChip, type Alignment, type ChipTone } from "@/components/ui";
import { fmtDate, fmtDateTime, fmtNumber, fmtPercent, fmtSigned, fmtTime } from "@/lib/format";
import type { IssueArticle, IssueCluster, IssueRecommendation, IssueStatement } from "@/lib/queries/issues";
import { fmtActors } from "@/components/overview/model";
import { hrefWith, safeUrl } from "./model";

const PRODUCT_LABEL: Record<string, string> = {
  daily: "Daily Brief",
  media_summary: "Media Summary",
  topic: "Media Summary topik",
  statement_map: "Peta Pernyataan",
};

const REC_KIND_LABEL: Record<string, string> = {
  arahan_ringkas: "Arahan ringkas",
  arahan_isu: "Arahan isu",
  usulan_agenda: "Usulan agenda",
  rekomendasi_klaster: "Rekomendasi klaster",
};

const PRIORITY_TONE: Record<IssueRecommendation["priority"], ChipTone> = { P1: "brand", P2: "gold", P3: "neutral" };

function ExtLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-baseline gap-1 font-semibold text-fg underline decoration-line-strong hover:decoration-fg"
    >
      {children}
      <ExternalLink aria-hidden className="size-3.5 shrink-0 self-center text-fg-subtle" />
      <span className="sr-only">(membuka tab baru)</span>
    </a>
  );
}

/** Recommendations grouped by product (Daily Brief first). */
export function RecommendationList({ items }: { items: IssueRecommendation[] }) {
  const groups = new Map<string, IssueRecommendation[]>();
  for (const r of items) {
    const k = r.product ?? "lain";
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  // First product (Daily Brief when present) stays open; the rest are one click away (layer 3).
  return (
    <div className="space-y-4">
      {[...groups.entries()].map(([product, recs], i) => {
        const label = PRODUCT_LABEL[product] ?? "Lainnya";
        const list = <RecList recs={recs} />;
        return i === 0 ? (
          <div key={product}>
            <h3 className="meta mb-2">{label}</h3>
            {list}
          </div>
        ) : (
          <details key={product} className="group">
            <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-[var(--radius-sm)] text-sm font-semibold text-fg-muted hover:text-fg">
              <ChevronRight aria-hidden className="size-4 transition-transform duration-[var(--dur-fast)] group-open:rotate-90" />
              {label} <span className="num text-fg-subtle">({fmtNumber(recs.length)})</span>
            </summary>
            <div className="mt-2">{list}</div>
          </details>
        );
      })}
    </div>
  );
}

function RecList({ recs }: { recs: IssueRecommendation[] }) {
  return (
    <ol className="divide-y divide-line rounded-[var(--radius-md)] border border-line bg-surface">
      {recs.map((r) => {
        const actors = fmtActors(r.actors);
        const facts = [
          ["Waktu", r.timing],
          ["Pelaksana", actors],
          ["Tujuan", r.goal],
          ["Kanal", r.channel],
          ["Indikator", r.kpi],
          ["Risiko", r.risk],
        ].filter((f): f is [string, string] => !!f[1]);
        return (
          <li key={r.id} className="px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <Chip tone={PRIORITY_TONE[r.priority]}>
                {r.priority}
                {r.priorityLabel && ` · ${r.priorityLabel}`}
              </Chip>
              {r.kind && <span className="text-xs font-semibold text-fg-subtle">{REC_KIND_LABEL[r.kind] ?? r.kind}</span>}
            </div>
            <p className="mt-2 text-base text-fg">{r.action}</p>
            {facts.length > 0 && (
              <dl className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[max-content_1fr]">
                {facts.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="font-semibold text-fg-muted">{k}</dt>
                    <dd className="text-fg-muted">{v}</dd>
                  </div>
                ))}
              </dl>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Seed dates without a printed time are stored at 00.00 WIB: show the date only. */
function articleTime(d: Date | null): string | null {
  if (!d) return null;
  return fmtTime(d) === "00.00 WIB" ? fmtDate(d) : fmtDateTime(d);
}

/** Curated key articles carry sentiment and bullets; pipeline articles don't (their labels are still stubs). */
type ArticleItem = Pick<IssueArticle, "id" | "title" | "url" | "outlet" | "publishedAt"> &
  Partial<Pick<IssueArticle, "sentiment" | "bullets">>;

export function ArticleList({ items }: { items: ArticleItem[] }) {
  return (
    <ul className="divide-y divide-line rounded-[var(--radius-md)] border border-line bg-surface">
      {items.map((a) => {
        const href = safeUrl(a.url);
        const when = articleTime(a.publishedAt);
        return (
          <li key={a.id} className="px-4 py-3">
            <p className="text-base">{href ? <ExtLink href={href}>{a.title}</ExtLink> : <span className="font-semibold text-fg">{a.title}</span>}</p>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-fg-muted">
              {a.outlet && <span className="font-semibold">{a.outlet}</span>}
              {when && <span className="num">{when}</span>}
              {a.sentiment && <SentimentChip sentiment={a.sentiment} />}
              {!href && <span className="text-fg-subtle">Tautan tidak tercetak di PDF</span>}
            </p>
            {a.bullets && a.bullets.length > 0 && (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-fg-muted">
                {a.bullets.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function ClusterList({ items }: { items: IssueCluster[] }) {
  return (
    <ul className="space-y-3">
      {items.map((c) => (
        <li key={c.key} className="rounded-[var(--radius-md)] border border-line bg-surface px-4 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-semibold text-fg">{c.name}</p>
            <p className="num text-sm text-fg-muted">
              porsi {fmtPercent(c.sharePct)} · skor {fmtSigned(c.score)}
            </p>
          </div>
          {c.window && <p className="mt-0.5 text-xs text-fg-subtle">{c.window}</p>}
          {(c.positiveNarrative || c.criticalNarrative) && (
            <dl className="mt-2 grid gap-2 text-sm md:grid-cols-2">
              {c.positiveNarrative && (
                <div className="rounded-[var(--radius-sm)] bg-positive-soft px-3 py-2">
                  <dt className="font-semibold text-positive-fg">Narasi positif</dt>
                  <dd className="mt-0.5 text-fg">{c.positiveNarrative}</dd>
                </div>
              )}
              {c.criticalNarrative && (
                <div className="rounded-[var(--radius-sm)] bg-negative-soft px-3 py-2">
                  <dt className="font-semibold text-negative-fg">Narasi kritis</dt>
                  <dd className="mt-0.5 text-fg">{c.criticalNarrative}</dd>
                </div>
              )}
            </dl>
          )}
        </li>
      ))}
    </ul>
  );
}

const ALIGNMENT_ORDER: Alignment[] = ["menekan", "perlu_diselaraskan", "netral", "sejalan"];
const ALIGNMENT_WORD: Record<Alignment, string> = {
  menekan: "menekan",
  perlu_diselaraskan: "perlu diselaraskan",
  netral: "netral",
  sejalan: "sejalan",
};

export function StatementList({
  items,
  counts,
  date,
}: {
  items: IssueStatement[];
  counts: Record<Alignment, number>;
  date: string;
}) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const breakdown = ALIGNMENT_ORDER.filter((a) => counts[a] > 0)
    .map((a) => `${fmtNumber(counts[a])} ${ALIGNMENT_WORD[a]}`)
    .join(", ");
  return (
    <div>
      <p className="mb-3 text-sm text-fg-muted">
        {fmtNumber(total)} pernyataan tercatat ({breakdown}). Ditampilkan: pemicu, pernyataan baru, lalu yang menekan.{" "}
        <Link href={hrefWith("/tokoh", {}, { d: date })} className="font-semibold text-fg underline decoration-line-strong">
          Lihat register lengkap
        </Link>
      </p>
      <ul className="divide-y divide-line rounded-[var(--radius-md)] border border-line bg-surface">
        {items.map((s) => {
          const href = safeUrl(s.url);
          const who = [s.position, s.institutionAbbr].filter(Boolean).join(" · ");
          return (
            <li key={s.no} className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <AlignmentChip alignment={s.alignment} />
                {s.isTrigger && <Chip tone="negative">Pemicu</Chip>}
                {s.isNew && <Chip tone="gold">Baru</Chip>}
                <span className="num text-xs text-fg-subtle">No. {s.no}</span>
              </div>
              <p className="mt-2 text-sm">
                {s.officialSlug ? (
                  <Link
                    href={hrefWith(`/tokoh/${encodeURIComponent(s.officialSlug)}`, {}, { d: date })}
                    className="font-semibold text-fg underline decoration-line-strong"
                  >
                    {s.speaker}
                  </Link>
                ) : (
                  <span className="font-semibold text-fg">{s.speaker ?? s.institutionAbbr ?? "Tanpa nama"}</span>
                )}
                {who && <span className="text-fg-muted"> · {who}</span>}
              </p>
              <p className="mt-1 text-base text-fg">{s.summary}</p>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-fg-muted">
                {s.date && <span className="num">{fmtDate(s.date)}</span>}
                {s.outlets.length > 0 && <span>{s.outlets.join(", ")}</span>}
                {href && <ExtLink href={href}>Sumber</ExtLink>}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
