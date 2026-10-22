import Link from "next/link";
import { EmptyState } from "@/components/ui";
import { withParams, type SearchRecord } from "@/components/people/url";
import { cn } from "@/lib/cn";
import { fmtNumber, fmtPercent } from "@/lib/format";
import { MIN_LABELLED, type SentimentShare } from "./model";

const SEGMENTS = [
  { key: "pos", label: "Positif", color: "var(--positive)" },
  { key: "neu", label: "Netral", color: "var(--neutral-mark)" },
  { key: "neg", label: "Negatif", color: "var(--negative)" },
] as const;

/**
 * News sentiment per issue (old COMINT "Sentimen berita per isu"): one 100% bar per issue over its labelled
 * articles, with the positif/netral/negatif counts in text. Small samples are flagged, unlabelled issues say so.
 */
export function IssueSentiment({ rows, keep }: { rows: SentimentShare[]; keep: SearchRecord }) {
  if (rows.length === 0) return <EmptyState description="Belum ada berita yang cocok dengan isu terpantau." />;
  return (
    <ul className="space-y-3.5">
      {rows.map((r) => (
        <li key={r.key} className="min-w-0">
          <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm">
            <Link
              href={withParams(`/isu/${encodeURIComponent(r.key)}`, keep)}
              className="min-w-0 truncate font-semibold text-fg hover:underline"
            >
              {r.label}
            </Link>
            <span className={cn("num shrink-0 text-xs", r.small ? "text-fg-subtle" : "text-fg-muted")}>
              {r.labelled ? (
                <>
                  {SEGMENTS.map((s) => fmtPercent(r[s.key], { digits: 0 })).join(" / ")} · n={fmtNumber(r.labelled)}
                  {r.small && " · terlalu kecil"}
                </>
              ) : (
                `${fmtNumber(r.total)} berita · belum berlabel`
              )}
            </span>
          </div>
          {r.labelled > 0 ? (
            <div
              role="img"
              aria-label={`${r.label}: ${SEGMENTS.map((s) => `${s.label.toLowerCase()} ${fmtPercent(r[s.key], { digits: 0 })}`).join(", ")} dari ${fmtNumber(r.labelled)} berita berlabel`}
              className={cn("flex h-2 gap-[2px]", r.small && "opacity-60")}
            >
              {SEGMENTS.filter((s) => (r[s.key] ?? 0) > 0).map((s, i, all) => (
                <span
                  key={s.key}
                  className={cn(i === 0 && "rounded-l-full", i === all.length - 1 && "rounded-r-full")}
                  style={{ flexGrow: r[s.key] ?? 0, background: s.color }}
                />
              ))}
            </div>
          ) : (
            <div aria-hidden className="h-2 rounded-full border border-dashed border-line-strong" />
          )}
        </li>
      ))}
    </ul>
  );
}

export const SENTIMENT_NOTE = `Persentase dari berita yang sudah berlabel; di bawah ${MIN_LABELLED} berita berlabel ditandai terlalu kecil.`;
