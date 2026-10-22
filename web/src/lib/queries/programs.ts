import "server-only";
import { sql } from "@/lib/db";
import type { DayValue } from "@/components/media/model";
import type { ProgramRow, RecommendationRow } from "@/components/programs/model";

/** Column list as a fragment (a function so the pool is only created on first use). */
const programColumns = () => sql`
  p.key, p.name, p.issue_key, s.social_pro, s.social_kontra, s.social_note, s.news_verdict, s.news_sentiment,
  s.subtopics, s.top_comment_paraphrase, s.vm, s.level, s.provenance`;

/** Every program with its linked issue (for the range-mode Viral Meter trend), by name. */
export async function listAllPrograms(): Promise<{ key: string; name: string; issueKey: string | null }[]> {
  return sql`select key, name, issue_key from programs order by name`;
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
