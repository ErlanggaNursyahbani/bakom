import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { EmptyState } from "./EmptyState";
import { SortLink } from "./SortLink";

export interface Column<T> {
  key: string;
  header: ReactNode;
  /** Cell content. Default: String(row[key]). */
  render?: (row: T) => ReactNode;
  /** Enables sorting on this column; returns the comparable value. */
  sortValue?: (row: T) => number | string | null;
  align?: "left" | "right" | "center";
  /** Tailwind width/visibility classes, e.g. "w-32 hidden md:table-cell". */
  className?: string;
}

export interface TableProps<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  /** Layer 2: each row becomes a link to its detail (drawer route or page). */
  rowHref?: (row: T) => string;
  /** Current sort from the URL, "<columnKey>:<asc|desc>" (pass searchParams[sortParam]). */
  sort?: string | null;
  /** URL param holding the sort. Default "sort". Use distinct params for multiple tables on a page. */
  sortParam?: string;
  /** Visually hidden caption (accessibility). */
  caption: string;
  /** Max height before the body scrolls under the sticky header, e.g. "max-h-[480px]". */
  maxHeightClass?: string;
  empty?: ReactNode;
  dense?: boolean;
  /** Tint rows that need a second look (Hollis). Colour is never the only signal: keep a chip in the row. */
  rowTone?: (row: T) => "negative" | "gold" | undefined;
  className?: string;
}

const ROW_TONE = {
  negative: "bg-negative-soft/60 hover:bg-negative-soft",
  gold: "bg-gold-soft/60 hover:bg-gold-soft",
};

function parseSort(sort: string | null | undefined): { key: string; dir: "asc" | "desc" } | null {
  if (!sort) return null;
  const [key, dir] = sort.split(":");
  return key ? { key, dir: dir === "asc" ? "asc" : "desc" } : null;
}

/**
 * Server-rendered table. Sorting lives in the URL (`?sort=vm:desc`), so it works without JS and is shareable.
 * Numbers: set align "right" and wrap values in <span className="num">.
 */
export function Table<T>({
  columns,
  rows,
  rowKey,
  rowHref,
  sort,
  sortParam = "sort",
  caption,
  maxHeightClass,
  empty,
  dense,
  rowTone,
  className,
}: TableProps<T>) {
  const active = parseSort(sort);
  const sortCol = active && columns.find((c) => c.key === active.key && c.sortValue);
  const sorted = sortCol
    ? [...rows].sort((a, b) => {
        const va = sortCol.sortValue!(a);
        const vb = sortCol.sortValue!(b);
        if (va === vb) return 0;
        if (va === null) return 1; // nulls last regardless of direction
        if (vb === null) return -1;
        const cmp = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "id");
        return active!.dir === "asc" ? cmp : -cmp;
      })
    : rows;

  if (rows.length === 0) return <>{empty ?? <EmptyState />}</>;

  const alignCls = (a?: Column<T>["align"]) =>
    a === "right" ? "text-right tabular-nums" : a === "center" ? "text-center" : "text-left";
  const cellPad = dense ? "px-3 py-2" : "px-4 py-3.5";

  return (
    // relative: sr-only cell text (position:absolute) must be clipped by this scroller, not widen the page.
    <div className={cn("relative overflow-auto rounded-[var(--radius-lg)] border border-line bg-surface", maxHeightClass, className)}>
      <table className={cn("w-full border-collapse", dense ? "text-sm" : "text-base")}>
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 z-10 bg-surface shadow-[inset_0_-1px_0_var(--line-strong)]">
          <tr>
            {columns.map((c) => {
              const isActive = active?.key === c.key && !!c.sortValue;
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={isActive ? (active!.dir === "asc" ? "ascending" : "descending") : undefined}
                  className={cn(
                    dense ? "px-3 py-2" : "px-4 py-2.5",
                    "font-display text-xs font-extrabold tracking-[0.12em] whitespace-nowrap text-fg-subtle uppercase",
                    alignCls(c.align),
                    c.className,
                  )}
                >
                  {c.sortValue ? (
                    <SortLink param={sortParam} column={c.key} active={isActive ? active!.dir : null} align={c.align}>
                      {c.header}
                    </SortLink>
                  ) : (
                    c.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => {
            const href = rowHref?.(row);
            const tone = rowTone?.(row);
            return (
              <tr
                key={rowKey(row)}
                className={cn(
                  "border-b border-line last:border-b-0",
                  tone && ROW_TONE[tone],
                  href &&
                    "relative cursor-pointer transition-colors duration-[var(--dur-fast)] ease-[var(--ease-out)] active:bg-line/60",
                  href && !tone && "hover:bg-accent-soft",
                )}
              >
                {columns.map((c, i) => (
                  <td key={c.key} className={cn(cellPad, "align-middle text-fg", alignCls(c.align), c.className)}>
                    {/* First cell carries the row link; ::after stretches it over the whole row. */}
                    {href && i === 0 ? (
                      <Link
                        href={href}
                        className={cn(
                          "outline-none after:absolute after:inset-0 after:content-['']",
                          // Keyboard: the focus ring is drawn around the whole row via the stretched ::after.
                          "focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring",
                        )}
                        scroll={false}
                      >
                        {c.render ? c.render(row) : String((row as Record<string, unknown>)[c.key] ?? "—")}
                      </Link>
                    ) : c.render ? (
                      c.render(row)
                    ) : (
                      String((row as Record<string, unknown>)[c.key] ?? "—")
                    )}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
