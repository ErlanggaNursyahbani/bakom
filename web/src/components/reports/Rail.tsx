import Link from "next/link";
import { GitCompareArrows } from "lucide-react";
import { cn } from "@/lib/cn";
import { fmtDateTime } from "@/lib/format";
import type { ApprovalRow, VersionRow } from "@/lib/queries/reports";
import { DECISION_LABEL } from "@/lib/reports/workflow";

/** `fill` replaces the neutral background/text pair (no class merging here, so pass both). */
export function Initials({ name, className, fill = "bg-sunken text-fg-muted" }: { name: string | null; className?: string; fill?: string }) {
  const text = (name ?? "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  return (
    <span aria-hidden className={cn("inline-flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold", fill, className)}>
      {text || "?"}
    </span>
  );
}

/** Step fill per decision (DESIGN §10): approved = positive, submitted (awaiting) = gold, sent back = negative. */
const DECISION_FILL: Record<string, string> = {
  submit: "bg-gold-soft text-gold-fg",
  approve: "bg-positive-soft text-positive-fg",
  publish: "bg-positive-soft text-positive-fg",
  request_changes: "bg-negative-soft text-negative-fg",
  reject: "bg-negative-soft text-negative-fg",
};

/** A 1px connector from this step's circle down to the next one. */
const CONNECTOR =
  "relative before:absolute before:top-9 before:-bottom-4 before:left-4 before:w-px before:bg-line-strong last:before:hidden";

/** Approval chain, oldest first (Approva style: connected steps with who, what, when, comment). */
export function ApprovalChain({ rows, awaiting = false }: { rows: ApprovalRow[]; awaiting?: boolean }) {
  if (rows.length === 0) return <p className="text-sm text-fg-muted">Belum pernah diajukan.</p>;
  return (
    <ol className="flex flex-col gap-4">
      {rows.map((a) => (
        <li key={a.id} className={cn("flex gap-3", CONNECTOR)}>
          <Initials name={a.actorName} fill={DECISION_FILL[a.decision]} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-fg">{a.actorName ?? "Pengguna terhapus"}</p>
            <p className="mt-0.5 text-sm text-fg-muted">
              {DECISION_LABEL[a.decision] ?? a.decision} <span className="num text-fg-subtle">v{a.version}</span>
            </p>
            <p className="meta mt-1">{fmtDateTime(a.createdAt)}</p>
            {a.comment && <p className="mt-2 rounded-[var(--radius-sm)] bg-sunken px-3 py-2 text-sm text-fg-muted">{a.comment}</p>}
          </div>
        </li>
      ))}
      {awaiting && (
        <li className={cn("flex gap-3", CONNECTOR)}>
          <span aria-hidden className="inline-flex size-8 shrink-0 rounded-full border border-dashed border-line-strong" />
          <p className="min-w-0 flex-1 pt-1.5 text-sm text-fg-muted">Menunggu peninjau</p>
        </li>
      )}
    </ol>
  );
}

/** Version list, newest first. Each version (except v1) links to its diff against the previous one. */
export function VersionHistory({ rows, compareHref, selected }: { rows: VersionRow[]; compareHref: (v: number) => string; selected?: number }) {
  return (
    <ol className="flex flex-col">
      {rows.map((v) => (
        <li key={v.version} className="border-t border-line py-3 first:border-t-0 first:pt-0">
          <div className="flex items-start gap-3">
            <span className="num mt-0.5 w-8 shrink-0 text-sm font-bold text-fg">v{v.version}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-fg">{v.changeNote ?? "Tanpa catatan"}</p>
              <p className="text-xs text-fg-subtle">
                {v.authorName ?? "Pengguna terhapus"} · {fmtDateTime(v.createdAt)}
              </p>
            </div>
            {v.version > 1 && (
              <Link
                href={compareHref(v.version)}
                scroll={false}
                aria-current={selected === v.version ? "true" : undefined}
                aria-label={`Bandingkan versi ${v.version} dengan versi ${v.version - 1}`}
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-fg-muted hover:bg-sunken hover:text-fg aria-[current=true]:bg-sunken aria-[current=true]:text-fg"
              >
                <GitCompareArrows aria-hidden className="size-4" />
              </Link>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
