import "server-only";
import { sql as defaultSql, type Sql } from "@/lib/db";
import type { LiveWindow } from "@/lib/live";
import type { Level } from "@/lib/viral";
import { isAttentionLevel, type IssueRow, type Provenance } from "@/components/issues/model";
import { seriesKpi, type SeriesKpi, type SeriesPoint } from "@/components/overview/model";
import { latestEditionWith } from "./editions";
import { listIssueSnapshots } from "./issues";

/** Daily Score Narasi of online news (Media Summary). Pipeline may later add its own key. */
export const SCORE_NARASI_SERIES = "ms-score-narasi-harian";

export interface EditionFinding {
  title: string;
  body: string;
}

export interface OverviewEdition {
  date: string;
  asOf: Date | null;
  headline: string | null;
  summary: string | null;
  coverSentence: string | null;
  statusLevel: Level | null;
  statusNote: string | null;
  findings: EditionFinding[];
  provenance: Provenance | null;
}

export interface Arahan {
  id: number;
  issueKey: string | null;
  issueLabel: string | null;
  priority: "P1" | "P2" | "P3";
  timing: string | null;
  action: string;
  actors: string[];
  provenance: Provenance | null;
}

/** Summary + findings, from the latest edition that has them (may be older than the selected one). */
export interface EditionNotes {
  date: string;
  summary: string | null;
  findings: EditionFinding[];
  provenance: Provenance | null;
}

export interface Overview {
  edition: OverviewEdition;
  notes: EditionNotes | null;
  issues: IssueRow[];
  /** Siaga/Krisis count of the previous edition; null when there is none. */
  prevAttentionCount: number | null;
  scoreNarasi: SeriesKpi;
  arahan: Arahan[];
  /** Edition the Arahan P1 come from (latest one ≤ the selected edition that has them); null when none has. */
  arahanDate: string | null;
  /** The edition's daily brief (any status), for the header link. */
  dailyBriefId: string | null;
}

/** Everything Hari Ini shows for one edition; null when the edition does not exist. */
export async function getOverview(date: string, db: Sql = defaultSql): Promise<Overview | null> {
  const [edition] = await db<(Omit<OverviewEdition, "findings"> & { findings: unknown })[]>`
    select date, as_of, headline, summary, cover_sentence, status_level, status_note, findings, provenance
    from editions where date = ${date}`;
  if (!edition) return null;

  const [arahanDate, notesDate] = await Promise.all([
    latestEditionWith("arahan", date, db),
    latestEditionWith("findings", date, db),
  ]);
  const [issues, prev, points, arahan, brief, notes] = await Promise.all([
    listIssueSnapshots(date, db),
    db<{ level: Level | null }[]>`
      select level from issue_snapshots
      where edition_date = (select max(date) from editions where date < ${date})`,
    db<SeriesPoint[]>`
      select ts, value from series
      where series_key = ${SCORE_NARASI_SERIES}
        and ts < (${date}::date + 1)::timestamp at time zone 'Asia/Jakarta'
      order by ts desc limit 2`,
    // "Arahan Tindakan" = the Daily Brief's short directives (CONTRACT §4), P1 first.
    db<Arahan[]>`
      select r.id, r.issue_key, coalesce(i.short_name, i.name) as issue_label, r.priority, r.timing, r.action,
             r.actors, r.provenance
      from recommendations r
      left join issues i on i.key = r.issue_key
      where r.edition_date = ${arahanDate} and r.product = 'daily' and r.kind = 'arahan_ringkas'
      order by r.priority, r.sort_order, r.id`,
    db<{ id: string }[]>`
      select id from briefs where edition_date = ${date} and kind = 'daily'
      order by (status = 'published') desc, created_at desc limit 1`,
    db<(Omit<EditionNotes, "findings"> & { findings: unknown })[]>`
      select date, summary, findings, provenance from editions where date = ${notesDate}`,
  ]);

  return {
    edition: { ...edition, findings: parseFindings(edition.findings) },
    issues,
    prevAttentionCount: prev.length ? prev.filter((r) => isAttentionLevel(r.level)).length : null,
    scoreNarasi: seriesKpi(points, date),
    arahan,
    arahanDate,
    notes: notes[0] ? { ...notes[0], findings: parseFindings(notes[0].findings) } : null,
    dailyBriefId: brief[0]?.id ?? null,
  };
}

/** editions.findings jsonb → [{title, body}] (drops malformed entries). */
export function parseFindings(v: unknown): EditionFinding[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((f) =>
    f && typeof f === "object" && typeof (f as EditionFinding).body === "string"
      ? [{ title: String((f as EditionFinding).title ?? ""), body: (f as EditionFinding).body }]
      : [],
  );
}

/** The Daily Brief's longer directives: per issue ("arahan_isu") and the proposed agenda ("usulan_agenda"). */
export type DailyRecKind = "arahan_isu" | "usulan_agenda";

/** Daily Brief recommendations other than the short Arahan, from the latest edition ≤ `date` that has them. */
export async function listDailyRecommendations(
  date: string,
  db: Sql = defaultSql,
): Promise<{ date: string | null; items: (Arahan & { kind: DailyRecKind })[] }> {
  const [r] = await db<{ d: string | null }[]>`
    select max(edition_date) as d from recommendations
    where product = 'daily' and kind in ('arahan_isu', 'usulan_agenda') and edition_date <= ${date}`;
  const from = r?.d ?? null;
  if (!from) return { date: null, items: [] };
  const items = await db<(Arahan & { kind: DailyRecKind })[]>`
    select r.id, r.kind, r.issue_key, coalesce(i.short_name, i.name) as issue_label, r.priority, r.timing, r.action,
           r.actors, r.provenance
    from recommendations r
    left join issues i on i.key = r.issue_key
    where r.edition_date = ${from} and r.product = 'daily' and r.kind in ('arahan_isu', 'usulan_agenda')
    order by r.kind, r.priority, r.sort_order, r.id`;
  return { date: from, items };
}

export interface ArticleSentiment {
  /** Pipeline articles in the window. */
  total: number;
  positif: number;
  netral: number;
  negatif: number;
  /** Labelled articles whose label is not Jev's (interim one-shot or keyword stub). */
  interim: number;
}

/** Sentiment label counts of the window's pipeline articles; `interim` = labelled by anything but Jev. */
export async function articleSentiment(w: LiveWindow, db: Sql = defaultSql): Promise<ArticleSentiment> {
  const [r] = await db<ArticleSentiment[]>`
    select count(*)::int as total,
           count(*) filter (where a.sentiment = 'positif')::int as positif,
           count(*) filter (where a.sentiment = 'netral')::int as netral,
           count(*) filter (where a.sentiment = 'negatif')::int as negatif,
           count(*) filter (where a.sentiment is not null and coalesce(a.provenance->'label'->>'model', '') not like 'jev%')::int as interim
    from articles a
    where a.source like 'pipeline:%' and a.published_at >= ${w.from} and a.published_at < ${w.to}`;
  return r ?? { total: 0, positif: 0, netral: 0, negatif: 0, interim: 0 };
}
