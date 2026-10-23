import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { BriefStatusChip, Chip, EmptyState, Reveal } from "@/components/ui";
import { fmtDate, fmtDateTime, fmtRelative } from "@/lib/format";
import type { BriefRow } from "@/lib/queries/reports";
import { readPeriod } from "@/lib/reports/period";
import { reportLabel } from "@/lib/reports/quick";
import type { BriefStatus } from "@/lib/reports/workflow";
import { fmtCoverage } from "@/lib/range";
import { Initials } from "./Rail";

const EMPTY: Record<BriefStatus, string> = {
  draft: "Tidak ada draf. Mulai dari Generate cepat atau Report Topik Custom.",
  in_review: "Tidak ada brief yang menunggu persetujuan.",
  published: "Belum ada brief yang terbit.",
};

function activity(b: BriefRow, now: Date): { who: string | null; text: string; title: string } {
  if (b.status === "in_review" && b.submittedAt) {
    return { who: b.submittedByName, text: `Diajukan ${fmtRelative(b.submittedAt, now)}`, title: fmtDateTime(b.submittedAt) };
  }
  if (b.status === "published" && b.publishedAt) {
    return { who: b.lastEditorName, text: `Terbit ${fmtRelative(b.publishedAt, now)}`, title: fmtDateTime(b.publishedAt) };
  }
  return { who: b.lastEditorName, text: `Diubah ${fmtRelative(b.updatedAt, now)}`, title: fmtDateTime(b.updatedAt) };
}

/** Approva-style inbox: one row per brief, whole row opens the editor. */
export function BriefInbox({
  rows,
  status,
  userId,
  fourEyes,
  drafter = true,
}: {
  rows: BriefRow[];
  status: BriefStatus;
  userId: string;
  fourEyes: boolean;
  /** The viewer may draft (buat_draf_laporan); else the empty draft tab does not tell them to make one. */
  drafter?: boolean;
}) {
  if (rows.length === 0) return <EmptyState description={status === "draft" && !drafter ? "Tidak ada draf yang dibagikan kepada Anda." : EMPTY[status]} />;
  const now = new Date();
  return (
    <Reveal as="ul" className="flex flex-col overflow-hidden rounded-[var(--radius-md)] border border-line bg-surface shadow-1">
      {rows.map((b) => {
        const act = activity(b, now);
        const period = readPeriod(b.provenance);
        const ownVersion = fourEyes && b.status === "in_review" && b.contributorIds.includes(userId);
        return (
          <li key={b.id} className="border-t border-line first:border-t-0">
            <Link
              href={`/laporan/${b.id}`}
              className="group grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3 px-4 py-4 transition-colors duration-[var(--dur-fast)] hover:bg-sunken/60 focus-visible:bg-sunken/60 md:grid-cols-[auto_minmax(0,1fr)_auto_auto] md:items-center md:gap-x-4 md:px-5"
            >
              <Initials name={act.who} className="mt-0.5 md:mt-0" />
              <div className="min-w-0">
                <p className="font-bold text-balance text-fg">{b.title}</p>
                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-fg-muted">
                  <span>{reportLabel(b.kind, b.provenance)}</span>
                  <span aria-hidden>·</span>
                  <span>{period ? fmtCoverage(period.coverage) : `Edisi ${fmtDate(b.editionDate)}`}</span>
                  <span aria-hidden>·</span>
                  <span className="num">v{b.currentVersion}</span>
                </p>
              </div>
              {/* Under the title on mobile, a right-hand column from md up. */}
              <div className="col-start-2 row-start-2 mt-2 flex flex-col gap-1.5 md:col-start-3 md:row-start-1 md:mt-0 md:items-end">
                <div className="flex flex-wrap gap-1.5 md:justify-end">
                  {ownVersion && <Chip tone="neutral">Perlu peninjau lain</Chip>}
                  <BriefStatusChip status={b.status} />
                </div>
                <p className="text-sm text-fg-subtle" title={act.title}>
                  {act.text}
                  {act.who ? ` · ${act.who}` : ""}
                </p>
              </div>
              <ChevronRight
                aria-hidden
                className="col-start-3 row-start-1 mt-1 size-4 text-fg-subtle transition-transform duration-[var(--dur-fast)] group-hover:translate-x-0.5 md:col-start-4 md:mt-0"
              />
            </Link>
          </li>
        );
      })}
    </Reveal>
  );
}
