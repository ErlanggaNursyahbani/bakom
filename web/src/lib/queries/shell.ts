import "server-only";
import { LEVEL_SEVERITY, highestLevel, issueHref, type IssueRow } from "@/components/issues/model";
import { sql as defaultSql, type Sql } from "@/lib/db";
import type { Level, Tier } from "@/lib/viral";
import { listIssueSnapshots } from "./issues";

/** National status of one edition, for the top-bar status button and its popover. */
export interface ShellStatus {
  date: string;
  kind: "curated" | "pipeline";
  /** ISO instant the edition's data runs to. */
  asOf: string | null;
  /** Printed status, else the most severe stored issue level (derived, never invented). */
  level: Level | null;
  note: string | null;
}

/** One issue in the alert ticker. */
export interface TickerItem {
  key: string;
  label: string;
  vm: number | null;
  delta: number | null;
  tier: Tier | null;
  level: Level | null;
  href: string;
}

export interface ShellSnapshot {
  status: ShellStatus;
  ticker: TickerItem[];
  /** Module hrefs (lib/nav PRODUCT_NAV) with a Siaga/Krisis signal on this edition. */
  signals: string[];
}

const TICKER_SIZE = 8;
const alarming = (l: Level | null) => l === "siaga" || l === "krisis";

/** Top issues of every level: most severe first, then highest VM. */
function pickTicker(rows: readonly IssueRow[], date: string): TickerItem[] {
  return [...rows]
    .sort((a, b) => (b.level ? LEVEL_SEVERITY[b.level] : 0) - (a.level ? LEVEL_SEVERITY[a.level] : 0) || (b.vm ?? -1) - (a.vm ?? -1))
    .slice(0, TICKER_SIZE)
    .map((r) => ({ key: r.key, label: r.label, vm: r.vm, delta: r.delta, tier: r.tier, level: r.level, href: issueHref(r.key, date) }));
}

/** Status, ticker and module signals for one edition; null when the edition does not exist. */
export async function shellSnapshot(date: string, db: Sql = defaultSql): Promise<ShellSnapshot | null> {
  const [[ed], issues, [prog]] = await Promise.all([
    db<{ date: string; asOf: Date | null; statusLevel: Level | null; statusNote: string | null; kind: ShellStatus["kind"] }[]>`
      select date, as_of, status_level, status_note,
             case when provenance ? 'pipeline' then 'pipeline' else 'curated' end as kind
      from editions where date = ${date}`,
    listIssueSnapshots(date, db),
    db<{ alert: boolean }[]>`
      select exists(select 1 from program_snapshots where edition_date = ${date} and level in ('siaga', 'krisis')) as alert`,
  ]);
  if (!ed) return null;
  const level = ed.statusLevel ?? highestLevel(issues);
  const signals = [
    alarming(level) && "/",
    issues.some((r) => alarming(r.level)) && "/isu",
    prog?.alert && "/program",
  ].filter((s): s is string => !!s);
  return {
    status: { date: ed.date, kind: ed.kind, asOf: ed.asOf?.toISOString() ?? null, level, note: ed.statusNote },
    ticker: pickTicker(issues, date),
    signals,
  };
}
