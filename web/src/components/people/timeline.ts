/** Profile timeline grouping. Pure; unit-tested in timeline.test.ts. */
import { countAlignments, type AlignmentCounts, type StatementRow } from "./model";

export interface DayGroup<T> {
  date: string | null;
  items: T[];
  counts: AlignmentCounts;
  /** Statements flagged BARU in the edition. */
  fresh: number;
}

/** Statements per day, in input order (the query sorts newest first, undated last), with per-day counts. */
export function groupByDay<T extends Pick<StatementRow, "date" | "alignment" | "isNew">>(rows: readonly T[]): DayGroup<T>[] {
  const days = new Map<string | null, T[]>();
  for (const r of rows) days.set(r.date, [...(days.get(r.date) ?? []), r]);
  return [...days].map(([date, items]) => ({
    date,
    items,
    counts: countAlignments(items),
    fresh: items.filter((r) => r.isNew).length,
  }));
}
