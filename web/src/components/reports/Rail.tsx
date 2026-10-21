import Link from "next/link";
import { GitCompareArrows } from "lucide-react";
import { Chip, type ChipTone } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtDateTime } from "@/lib/format";
import type { ApprovalRow, VersionRow } from "@/lib/queries/reports";
import { DECISION_LABEL } from "@/lib/reports/workflow";

export function Initials({ name, className }: { name: string | null; className?: string }) {
  const text = (name ?? "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  return (
    <span aria-hidden className={cn("inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-sunken text-xs font-bold text-fg-muted", className)}>
      {text || "?"}
    </span>
  );
}

const DECISION_TONE: Record<string, ChipTone> = {
  submit: "gold",
  approve: "positive",
  publish: "positive",
  request_changes: "negative",
  reject: "negative",
};

/** Approval chain, oldest first (Approva style: who, what, when, comment). */
export function ApprovalChain({ rows }: { rows: ApprovalRow[] }) {
  if (rows.length === 0) return <p className="text-sm text-fg-muted">Belum pernah diajukan.</p>;
  return (
    <ol className="flex flex-col gap-4">
      {rows.map((a) => (
        <li key={a.id} className="flex gap-3">
          <Initials name={a.actorName} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-fg">{a.actorName ?? "Pengguna terhapus"}</p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <Chip tone={DECISION_TONE[a.decision] ?? "neutral"}>{DECISION_LABEL[a.decision] ?? a.decision}</Chip>
              <span className="num text-xs text-fg-subtle">v{a.version}</span>
            </div>
            <p className="mt-1 text-xs text-fg-subtle">{fmtDateTime(a.createdAt)}</p>
            {a.comment && <p className="mt-2 rounded-[var(--radius-sm)] bg-sunken px-3 py-2 text-sm text-fg-muted">{a.comment}</p>}
          </div>
        </li>
      ))}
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
