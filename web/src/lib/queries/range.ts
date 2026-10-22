import "server-only";
import type { AvatarImages } from "@/components/ui/Avatar";
import { sql as defaultSql, type Sql } from "@/lib/db";
import type { LiveWindow } from "@/lib/live";
import { coverage, rangeWindow, resolveRange, spanOf, type Coverage, type RangeState } from "@/lib/range";
import type { Level, Tier } from "@/lib/viral";
import { listEditionDays, type EditionDay } from "./editions";
import { getOutletVolume, listLiveByIssue, type LiveIssueGroup, type OutletVolume } from "./live";

/**
 * Period aggregates for the date-range chooser (CONTRACT "Date range"). Server-only; callers ran requireUser().
 * Every aggregate covers only the days that have data: callers show coverage, never fill the gaps.
 */

/** A span of WIB days, inclusive. */
export interface DateSpan {
  from: string;
  to: string;
}

export interface PageRange {
  state: RangeState;
  /** First and last day shown (a day is a one-day span). */
  span: DateSpan;
  first: string;
  latest: string;
  /** Days of the span that have an edition. */
  coverage: Coverage;
  /** The span's article window (07.00 WIB the day before `from` → 07.00 WIB on `to`, or now for the latest). */
  window: LiveWindow;
}

/**
 * What a page shows: the URL's day or range, resolved against the editions. Null when there are no editions
 * (render <EmptyState>). In day mode `state.date` is the edition date, exactly as resolveEditionDate() gave it.
 */
export async function resolvePageRange(
  searchParams: Record<string, string | string[] | undefined>,
  db: Sql = defaultSql,
): Promise<PageRange | null> {
  const editions = await listEditionDays(db);
  if (editions.length === 0) return null;
  const dates = editions.map((e) => e.date);
  const bounds = { first: dates[dates.length - 1], latest: dates[0] };
  const state = resolveRange(searchParams, dates, bounds);
  const span = spanOf(state);
  return {
    state,
    span,
    ...bounds,
    coverage: coverage(dates, span),
    window: rangeWindow(span, bounds.latest, new Date()),
  };
}

/** Editions inside the span, oldest first, curated (client PDFs) or pipeline (Viral Meter only). */
export async function editionsIn(span: DateSpan, db: Sql = defaultSql): Promise<EditionDay[]> {
  return db<EditionDay[]>`
    select date, case when provenance ? 'pipeline' then 'pipeline' else 'curated' end as kind
    from editions where date between ${span.from} and ${span.to} order by date`;
}

/* ---------- Viral Meter per issue ---------- */

export interface IssuePoint {
  date: string;
  vm: number | null;
  tier: Tier | null;
}

export interface IssueSeries {
  key: string;
  label: string;
  /** One point per day that has a snapshot, oldest first (gaps stay gaps). */
  points: IssuePoint[];
  /** The newest snapshot in the span. */
  latest: IssuePoint & { level: Level | null };
  /** Mean VM over the snapshots that have one, 1 decimal; null when none has. */
  avgVm: number | null;
  peak: { vm: number; date: string } | null;
  /** Snapshots with tier Tinggi (red). */
  daysTinggi: number;
  /** Last VM − first VM in the span; null with fewer than two VMs. */
  delta: number | null;
}

export interface IssueSeriesResult {
  /** Days in the span with at least one snapshot, oldest first (for coverage()). */
  days: string[];
  /** Highest average VM first (issues without a VM last, then by name). */
  issues: IssueSeries[];
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Viral Meter per issue across the span, from issue_snapshots. */
export async function issueSeries(span: DateSpan, db: Sql = defaultSql): Promise<IssueSeriesResult> {
  const rows = await db<(IssuePoint & { issueKey: string; label: string; level: Level | null })[]>`
    select s.edition_date as date, s.issue_key, coalesce(i.short_name, i.name) as label, s.vm, s.tier, s.level
    from issue_snapshots s join issues i on i.key = s.issue_key
    where s.edition_date between ${span.from} and ${span.to}
    order by s.issue_key, s.edition_date`;
  const byIssue = Map.groupBy(rows, (r) => r.issueKey);
  const issues = [...byIssue.values()].map((rs): IssueSeries => {
    const vms = rs.filter((r): r is typeof r & { vm: number } => r.vm !== null);
    const last = rs[rs.length - 1];
    return {
      key: last.issueKey,
      label: last.label,
      points: rs.map(({ date, vm, tier }) => ({ date, vm, tier })),
      latest: { date: last.date, vm: last.vm, tier: last.tier, level: last.level },
      avgVm: vms.length ? round1(vms.reduce((a, r) => a + r.vm, 0) / vms.length) : null,
      peak: vms.reduce<{ vm: number; date: string } | null>((p, r) => (p && p.vm >= r.vm ? p : { vm: r.vm, date: r.date }), null),
      daysTinggi: rs.filter((r) => r.tier === "red").length,
      delta: vms.length >= 2 ? round1(vms[vms.length - 1].vm - vms[0].vm) : null,
    };
  });
  issues.sort((a, b) => (b.avgVm ?? -1) - (a.avgVm ?? -1) || a.label.localeCompare(b.label, "id"));
  return { days: [...new Set(rows.map((r) => r.date))].sort(), issues };
}

/* ---------- Pipeline articles ---------- */

export interface ArticleStats extends OutletVolume {
  /** Articles per news day (07.00 → 07.00 WIB, named by its closing day), only days that have any, oldest first. */
  perDay: { date: string; articles: number }[];
  /** Issues with the most articles first, each with its newest articles. */
  issues: LiveIssueGroup[];
}

/**
 * Pipeline article volume in the page's window: totals, per day, per outlet (top `outlets`) and per issue
 * (top `issues`, `perIssue` newest articles each). Stance/sentiment is a stub and is never read.
 */
export async function articleStats(
  { span, window: w }: Pick<PageRange, "span" | "window">,
  { outlets = 10, issues = 10, perIssue = 3 }: { outlets?: number; issues?: number; perIssue?: number } = {},
  db: Sql = defaultSql,
): Promise<ArticleStats> {
  const [volume, groups, perDay] = await Promise.all([
    getOutletVolume(w, outlets, db),
    listLiveByIssue(w, perIssue, db),
    // An article at t belongs to the news day ending at the next 07.00 WIB: (t WIB + 17 h)::date.
    // The latest day's window runs on to now, past 07.00: those articles still count for `span.to`.
    db<{ date: string; articles: number }[]>`
      select least(((a.published_at at time zone 'Asia/Jakarta') + interval '17 hours')::date, ${span.to}::date) as date,
             count(*)::int as articles
      from articles a
      where a.source like 'pipeline:%' and a.published_at >= ${w.from} and a.published_at < ${w.to}
      group by 1 order by 1`,
  ]);
  return { ...volume, perDay, issues: groups.slice(0, issues) };
}

/* ---------- Statements (curated register) ---------- */

export interface RangeStatement extends AvatarImages {
  id: number;
  /** The day the statement was made. */
  date: string;
  /** The curated edition whose register lists it (provenance). */
  editionDate: string;
  officialSlug: string | null;
  officialName: string | null;
  speakerName: string | null;
  speakerPosition: string | null;
  institutionAbbr: string | null;
  summary: string;
  alignment: "sejalan" | "perlu_diselaraskan" | "menekan" | "netral";
  isNew: boolean;
  isTrigger: boolean;
  outlets: string[];
  url: string | null;
  provenance: unknown;
}

/**
 * Statements made inside the span (statements.date), newest first. A statement repeated in several editions'
 * registers is listed once, from the newest register.
 */
export async function statementsIn(span: DateSpan, db: Sql = defaultSql): Promise<RangeStatement[]> {
  return db<RangeStatement[]>`
    select * from (
      select distinct on (coalesce(s.official_slug, s.speaker_name), s.date, s.summary)
             s.id, s.date, s.edition_date, s.official_slug, o.name as official_name, s.speaker_name, s.speaker_position,
             s.institution_abbr, s.summary, s.alignment, s.is_new, s.is_trigger, s.outlets, s.url, s.provenance,
             o.avatar_path, o.avatar_credit, o.avatar_source_url, i.logo_path, i.logo_credit, i.logo_source_url
      from statements s
      left join officials o on o.slug = s.official_slug
      left join institutions i on i.abbr = coalesce(o.institution_abbr, s.institution_abbr)
      where s.date between ${span.from} and ${span.to}
      order by coalesce(s.official_slug, s.speaker_name), s.date, s.summary, s.edition_date desc
    ) x
    order by date desc, id desc`;
}
