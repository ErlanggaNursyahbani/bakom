import { ExternalLink, FileText } from "lucide-react";
import { SectionLegend } from "@/components/ui";
import { cn } from "@/lib/cn";
import { NO_DATA, fmtNumber, fmtSigned } from "@/lib/format";
import { ALIGNMENTS, ALIGNMENT_COLOR, ALIGNMENT_LABEL, netTone, scopeLabel, type AlignmentCounts, type Provenance } from "./model";

/**
 * Signed net score (−100..100) with a tiny diverging bar. The number stays in text ink; the bar carries polarity.
 * `scope` (optional) names where the figure comes from (Umum / MBG / Karhutla).
 */
export function NetValue({ value, scope, className }: { value: number | null; scope?: string | null; className?: string }) {
  if (value === null) {
    return (
      <span className={cn("text-fg-subtle", className)} title={NO_DATA}>
        —
      </span>
    );
  }
  const tone = netTone(value);
  const half = Math.min(50, Math.abs(value) / 2);
  return (
    <span className={cn("inline-flex items-center justify-end gap-2", className)}>
      <span aria-hidden className="relative hidden h-1.5 w-14 rounded-full bg-sunken sm:block">
        <span className="absolute inset-y-[-2px] left-1/2 w-px bg-line-strong" />
        <span
          className={cn(
            "absolute inset-y-0 rounded-full",
            tone === "positive" ? "bg-positive" : tone === "negative" ? "bg-negative" : "bg-neutral",
          )}
          style={value >= 0 ? { left: "50%", width: `${half}%` } : { right: "50%", width: `${half}%` }}
        />
      </span>
      <span className="num font-semibold text-fg">{fmtSigned(value)}</span>
      {scope && <span className="text-xs text-fg-subtle">{scopeLabel(scope)}</span>}
    </span>
  );
}

/** Phone layout of the two sentiment columns, stacked under the name (the columns are hidden below md). */
export function StackedSentiment({ news, comments }: { news: { value: number; scope?: string | null } | null; comments: { value: number; scope?: string | null } | null }) {
  return (
    <span className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm md:hidden">
      <span className="inline-flex items-center gap-1.5">
        <span className="text-fg-subtle">Berita</span>
        <NetValue value={news?.value ?? null} scope={news?.scope} />
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="text-fg-subtle">Komentar</span>
        <NetValue value={comments?.value ?? null} scope={comments?.scope} />
      </span>
    </span>
  );
}

/** Statement mix as one segmented bar + total. Accessible text lists every non-zero count. */
export function AlignmentBar({ counts, className }: { counts: AlignmentCounts; className?: string }) {
  if (counts.total === 0) {
    return (
      <span className={cn("text-fg-subtle", className)} title={NO_DATA}>
        —
      </span>
    );
  }
  const summary = ALIGNMENTS.filter((a) => counts[a] > 0)
    .map((a) => `${ALIGNMENT_LABEL[a]} ${fmtNumber(counts[a])}`)
    .join(", ");
  return (
    <span className={cn("inline-flex items-center justify-end gap-2", className)} title={summary}>
      <span aria-hidden className="flex h-2 w-20 gap-[2px] overflow-hidden rounded-full">
        {ALIGNMENTS.filter((a) => counts[a] > 0).map((a) => (
          <span key={a} style={{ flexGrow: counts[a], background: ALIGNMENT_COLOR[a] }} />
        ))}
      </span>
      <span className="num w-6 text-right font-semibold text-fg">{fmtNumber(counts.total)}</span>
      <span className="sr-only">pernyataan: {summary}</span>
    </span>
  );
}

/** Layer-3 provenance line: "Sumber: Peta_Pernyataan.pdf, hlm. 20". */
export function ProvenanceNote({ provenance, className }: { provenance: Provenance | null | undefined; className?: string }) {
  if (!provenance?.pdf) return null;
  return (
    <p className={cn("meta inline-flex items-center gap-1.5", className)}>
      <FileText aria-hidden className="size-3.5" />
      Sumber: {provenance.pdf}
      {provenance.page ? `, hlm. ${provenance.page}` : ""}
    </p>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** External source links (http/https only — callers pass already-filtered URLs). */
export function SourceLinks({ urls, className }: { urls: string[]; className?: string }) {
  if (urls.length === 0) return <p className={cn("text-sm text-fg-subtle", className)}>Belum ada data tautan sumber.</p>;
  return (
    <ul className={cn("space-y-1.5", className)}>
      {urls.map((u) => (
        <li key={u}>
          <a
            href={u}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex max-w-full items-center gap-1.5 rounded-[var(--radius-sm)] text-sm font-semibold text-fg underline decoration-line-strong underline-offset-4 hover:decoration-fg"
          >
            <ExternalLink aria-hidden className="size-3.5 shrink-0" />
            <span className="truncate">{hostOf(u)}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** The one legend for alignment-coloured marks in a section (AlignmentBar segments). */
export function AlignmentLegend({ className }: { className?: string }) {
  return (
    <SectionLegend
      className={className}
      items={ALIGNMENTS.map((a) => ({
        label: ALIGNMENT_LABEL[a],
        color: ALIGNMENT_COLOR[a],
      }))}
    />
  );
}
