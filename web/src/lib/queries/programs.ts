import "server-only";
import { sql } from "@/lib/db";
import type { DayValue } from "@/components/media/model";
import type { LiveWindow } from "@/lib/live";
import type { ProgramIssue, ProgramRow, RecommendationRow } from "@/components/programs/model";

/** Column list as a fragment (a function so the pool is only created on first use). */
const programColumns = () => sql`
  p.key, p.name, p.issue_key, s.social_pro, s.social_kontra, s.social_note, s.news_verdict, s.news_sentiment,
  s.subtopics, s.top_comment_paraphrase, s.vm, s.level, s.provenance`;

/** Every program with its linked issue (for the range-mode Viral Meter trend), by name. */
export async function listAllPrograms(): Promise<{ key: string; name: string; issueKey: string | null }[]> {
  return sql`select key, name, issue_key from programs order by name`;
}

/**
 * Every program with its linked issue's snapshot on `date` (VM, level, pro/kontra and the labelled-article count
 * behind them); the snapshot fields are null when the issue has none that day. For the priority map.
 */
export async function listProgramIssues(date: string): Promise<ProgramIssue[]> {
  return sql<ProgramIssue[]>`
    select p.key, p.name, p.issue_key, i.name as issue_name, s.vm, s.pro_pct, s.kontra_pct, s.level,
           case when s.provenance->>'labelled' ~ '^[0-9]+$' then (s.provenance->>'labelled')::int end as labelled
    from programs p
    left join issues i on i.key = p.issue_key
    left join issue_snapshots s on s.issue_key = p.issue_key and s.edition_date = ${date}
    order by p.name`;
}

/** Programs with a snapshot in the edition. */
export async function listPrograms(date: string): Promise<ProgramRow[]> {
  return sql<ProgramRow[]>`
    select ${programColumns()}
    from program_snapshots s join programs p on p.key = s.program_key
    where s.edition_date = ${date}
    order by p.name`;
}

export async function getProgram(date: string, key: string): Promise<ProgramRow | null> {
  const [row] = await sql<ProgramRow[]>`
    select ${programColumns()}
    from programs p left join program_snapshots s on s.program_key = p.key and s.edition_date = ${date}
    where p.key = ${key}`;
  return row ?? null;
}

/** Recommendations of the edition that target the program's issue. */
export async function listProgramRecommendations(date: string, issueKey: string | null): Promise<RecommendationRow[]> {
  if (!issueKey) return [];
  return sql<RecommendationRow[]>`
    select id, product, kind, priority, priority_label, timing, action, actors, kpi, goal, channel, risk, sort_order
    from recommendations
    where edition_date = ${date} and issue_key = ${issueKey}
    order by priority, sort_order nulls last, id`;
}

/** Daily Score Narasi of the program (series `<key>-score-narasi-harian`), last `days` WIB days up to the edition. */
export async function getProgramScoreSeries(
  date: string,
  key: string,
  days: number,
): Promise<{ points: DayValue[]; label: string | null }> {
  const seriesKey = `${key}-score-narasi-harian`;
  const [points, meta] = await Promise.all([
    sql<DayValue[]>`
      select to_char(ts at time zone 'Asia/Jakarta', 'YYYY-MM-DD') as day, value
      from series
      where series_key = ${seriesKey} and value is not null
        and ts >= (${date}::date - ${days - 1}::int)::timestamp at time zone 'Asia/Jakarta'
        and ts < (${date}::date + 1)::timestamp at time zone 'Asia/Jakarta'
      order by ts`,
    sql<{ label: string | null }[]>`select label from series_meta where series_key = ${seriesKey}`,
  ]);
  return { points, label: meta[0]?.label ?? null };
}

/** Most recent edition that has program snapshots (for the empty-edition link). */
export async function latestProgramEdition(): Promise<string | null> {
  const [r] = await sql<{ d: string | null }[]>`select max(edition_date) as d from program_snapshots`;
  return r?.d ?? null;
}

/** Pipeline articles per issue in the window (for the portfolio's "Berita 7 hari"); issues without any are absent. */
export async function countIssueArticles(issueKeys: string[], w: LiveWindow): Promise<Map<string, number>> {
  if (issueKeys.length === 0) return new Map();
  const rows = await sql<{ issueKey: string; articles: number }[]>`
    select a.issue_key, count(*)::int as articles
    from articles a
    where a.issue_key = any(${issueKeys}) and a.source like 'pipeline:%'
      and a.published_at >= ${w.from} and a.published_at < ${w.to}
    group by 1`;
  return new Map(rows.map((r) => [r.issueKey, r.articles]));
}
