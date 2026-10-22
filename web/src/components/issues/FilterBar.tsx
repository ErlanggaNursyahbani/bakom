import Link from "next/link";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { fmtNumber } from "@/lib/format";
import {
  KIND_FILTER_OPTIONS,
  LEVEL_FILTER_OPTIONS,
  TIER_FILTER_OPTIONS,
  facetCount,
  hrefWith,
  type FilterFields,
  type IssueFilters,
  type QueryState,
} from "./model";

type Dim = keyof IssueFilters;

const GROUPS: { dim: Dim; label: string; options: { value: string; label: string }[] }[] = [
  { dim: "level", label: "Level", options: LEVEL_FILTER_OPTIONS },
  { dim: "tier", label: "Tier VM", options: TIER_FILTER_OPTIONS },
  { dim: "kind", label: "Jenis", options: KIND_FILTER_OPTIONS },
];

/** URL filters for /isu. Each option is a link; clicking the active one clears it. Counts are faceted. */
export function FilterBar({ rows, filters, query }: { rows: FilterFields[]; filters: IssueFilters; query: QueryState }) {
  const active = GROUPS.some((g) => filters[g.dim] !== null);
  return (
    <nav aria-label="Filter isu" className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-8">
      {/* No issue has a level yet (sentiment labels pending): a Level group would only say "Tanpa level".
          Range-mode rows have no kind, so no Jenis group either. */}
      {GROUPS.filter((g) => (g.dim !== "level" && g.dim !== "kind") || rows.some((r) => r[g.dim])).map((g) => (
        <div key={g.dim} role="group" aria-labelledby={`f-${g.dim}`} className="flex min-w-0 items-center gap-3">
          <span id={`f-${g.dim}`} className="w-16 shrink-0 text-sm font-semibold text-fg-muted lg:w-auto">
            {g.label}
          </span>
          <ul className="-my-1 flex gap-1.5 overflow-x-auto py-1">
            {g.options.map((o) => {
              const on = filters[g.dim] === o.value;
              const n = facetCount(rows, filters, g.dim, o.value);
              return (
                <li key={o.value}>
                  <Link
                    href={hrefWith("/isu", query, { [g.dim]: on ? null : o.value, item: null })}
                    scroll={false}
                    aria-current={on ? "true" : undefined}
                    className={cn(
                      "inline-flex h-10 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold whitespace-nowrap md:h-8",
                      "transition-colors duration-[var(--dur-fast)]",
                      on
                        ? "border-brand bg-brand text-on-brand"
                        : "border-line bg-surface text-fg-muted hover:border-line-strong hover:bg-sunken hover:text-fg",
                      !on && n === 0 && "border-dashed",
                    )}
                  >
                    {o.label}
                    <span className={cn("num text-xs", on ? "text-on-brand" : "text-fg-subtle")}>{fmtNumber(n)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {active && (
        <Link
          href={hrefWith("/isu", query, { level: null, tier: null, kind: null, item: null })}
          scroll={false}
          className="inline-flex h-10 items-center gap-1 self-start rounded-[var(--radius-sm)] px-2 text-sm font-semibold text-fg-muted hover:bg-sunken hover:text-fg md:h-8 lg:self-auto"
        >
          <X aria-hidden className="size-4" />
          Hapus filter
        </Link>
      )}
    </nav>
  );
}
