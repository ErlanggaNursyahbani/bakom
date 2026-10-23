import type { ReactNode } from "react";
import Link from "next/link";
import { FileText } from "lucide-react";
import { Chip, EmptyState, FallbackNote, SectionPanel, type ChipTone } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { issueHref } from "@/components/issues/model";
import type { Arahan } from "@/lib/queries/overview";
import { fmtActors } from "./model";

/** Filled priority chip: P1 solid red, P2 orange, P3 gold (text says the priority; colour is never the only cue). */
const PRIORITY_TONE: Record<Arahan["priority"], ChipTone> = { P1: "negative-solid", P2: "orange", P3: "gold" };

/** Numbered directives: when (teal), priority chip, the action, then who and which issue; `aside` = per-card action. */
export function ArahanItems({
  items,
  hrefFor,
  aside,
}: {
  items: Arahan[];
  hrefFor: (issueKey: string) => string;
  aside?: (a: Arahan) => ReactNode;
}) {
  return (
    <ol className="divide-y divide-line">
      {items.map((a, i) => {
        const actors = fmtActors(a.actors);
        return (
          <li key={a.id} className="flex gap-3 py-4 first:pt-0 last:pb-0">
            <span
              aria-hidden
              className="num mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-gold-soft text-xs font-bold text-gold-fg"
            >
              {i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <p className="font-display text-sm font-extrabold text-accent-fg">{a.timing ?? "Waktu belum ditentukan"}</p>
                <span className="flex shrink-0 items-center gap-2">
                  {aside?.(a)}
                  <Chip tone={PRIORITY_TONE[a.priority]}>{a.priority}</Chip>
                </span>
              </div>
              <p className="mt-1 text-base text-pretty text-fg">{a.action}</p>
              {(actors || (a.issueKey && a.issueLabel)) && (
                <p className="mt-1.5 text-sm text-fg-muted">
                  {actors && (
                    <>
                      <span className="text-fg-subtle">Siapa: </span>
                      <span className="font-semibold">{actors}</span>
                    </>
                  )}
                  {actors && a.issueKey && a.issueLabel && <span aria-hidden> · </span>}
                  {a.issueKey && a.issueLabel && (
                    <Link
                      href={hrefFor(a.issueKey)}
                      className="font-semibold text-fg-muted underline decoration-line-strong underline-offset-4 hover:text-fg hover:decoration-accent"
                    >
                      isu {a.issueLabel}
                    </Link>
                  )}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** "Arahan Tindakan Bakom · 24–72 jam": the Daily Brief's short directives, in a highlighted (cream) panel. */
export function ArahanList({
  items,
  date,
  from,
  periodFrom,
  hrefFor = (key) => issueHref(key, date),
  aside,
  actions,
  className,
}: {
  items: Arahan[];
  date: string;
  /** Edition the items come from, when it is older than `date`. */
  from: string | null;
  /** Range mode: always name the source edition and whether it lies inside the period. */
  periodFrom?: string;
  hrefFor?: (issueKey: string) => string;
  /** Per-card action (Tugaskan). */
  aside?: (a: Arahan) => ReactNode;
  /** Panel header actions (Salin). */
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <SectionPanel
      as="aside"
      tone="cream"
      title="Arahan Tindakan Bakom · 24–72 jam"
      description="Langkah komunikasi prioritas dari Daily Brief."
      actions={actions}
      className={className}
    >
      {periodFrom && from ? (
        <p className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1">
          <Chip icon={<FileText aria-hidden />}>Edisi {fmtDate(from)}</Chip>
          <span className="meta">
            {from >= periodFrom ? "edisi kurasi terakhir dalam periode" : "sebelum periode: belum ada arahan di periode ini"}
          </span>
        </p>
      ) : (
        <FallbackNote from={from} date={date} className="mb-4" />
      )}
      {items.length === 0 ? (
        <EmptyState className="py-6 md:py-6" description="Belum ada Daily Brief yang memuat arahan tindakan." />
      ) : (
        <ArahanItems items={items} hrefFor={hrefFor} aside={aside} />
      )}
    </SectionPanel>
  );
}
