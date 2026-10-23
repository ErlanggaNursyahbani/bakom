import "server-only";
import { sql as defaultSql, type Sql } from "@/lib/db";
import type { Alignment, Sentiment } from "@/components/ui";
import {
  toIssueRow,
  type IssueKind,
  type IssueRow,
  type IssueSnapshotRecord,
  type Provenance,
} from "@/components/issues/model";
import type { Level } from "@/lib/viral";
import { latestEditionWith } from "./editions";

/**
 * Issue queries for /, /isu and /isu/[key]. Server-only; every caller must have run requireUser().
 * `db` is injectable for integration tests (defaults to the app pool).
 */

/** All issue snapshots of an edition, in printed rank order, with the previous edition's VM for Δ. */
export async function listIssueSnapshots(date: string, db: Sql = defaultSql): Promise<IssueRow[]> {
  return (await snapshots(db, date, null)).map(toIssueRow);
}

/** VM per issue over the last `editions` editions up to `date`, oldest first; null where an edition has no snapshot. */
export async function listVmHistory(date: string, editions: number, db: Sql = defaultSql): Promise<Map<string, (number | null)[]>> {
  const rows = await db<{ issueKey: string; vms: (number | null)[] }[]>`
    with d as (select date from editions where date <= ${date} order by date desc limit ${editions})
    select i.key as issue_key, array_agg(s.vm::float8 order by d.date) as vms
    from issues i cross join d
    left join issue_snapshots s on s.issue_key = i.key and s.edition_date = d.date
    group by i.key`;
  return new Map(rows.map((r) => [r.issueKey, r.vms]));
}

function snapshots(db: Sql, date: string, key: string | null) {
  return db<IssueSnapshotRecord[]>`
    -- A curated and a pipeline VM use different methods: no Δ from the previous edition across the two kinds.
    with prev as (
      select p.date as d from editions p, editions c
      where c.date = ${date} and p.date = (select max(date) from editions where date < ${date})
        and coalesce(p.provenance ? 'pipeline', false) = coalesce(c.provenance ? 'pipeline', false))
    select i.key, i.name, i.short_name, i.kind, i.responsible_kl,
           s.vm, s.vm_prev, p.vm as prev_edition_vm, s.tier, s.level,
           s.kontra_pct, s.pro_pct, s.online_share, s.social_share,
           s.trigger, s.summary, s.rank, s.provenance
    from issue_snapshots s
    join issues i on i.key = s.issue_key
    left join issue_snapshots p on p.issue_key = s.issue_key and p.edition_date = (select d from prev)
    where s.edition_date = ${date} ${key === null ? db`` : db`and s.issue_key = ${key}`}
    order by s.rank nulls last, s.vm desc nulls last, i.name`;
}

export interface IssueBase {
  key: string;
  name: string;
  shortName: string | null;
  kind: IssueKind;
  responsibleKl: string[];
}

export interface VmPoint {
  date: string;
  vm: number | null;
  level: Level | null;
}

export interface IssueRecommendation {
  id: number;
  product: string | null;
  kind: string | null;
  priority: "P1" | "P2" | "P3";
  priorityLabel: string | null;
  timing: string | null;
  action: string;
  actors: string[];
  kpi: string | null;
  goal: string | null;
  channel: string | null;
  risk: string | null;
  provenance: Provenance | null;
}

export interface IssueArticle {
  id: number;
  title: string;
  url: string | null;
  outlet: string | null;
  publishedAt: Date | null;
  sentiment: Sentiment | null;
  bullets: string[];
  provenance: Provenance | null;
}

export interface IssueCluster {
  key: string;
  name: string;
  scope: string | null;
  window: string | null;
  sharePct: number | null;
  score: number | null;
  positiveNarrative: string | null;
  criticalNarrative: string | null;
  provenance: Provenance | null;
}

export interface IssueStatement {
  no: number;
  date: string | null;
  summary: string;
  alignment: Alignment;
  isNew: boolean;
  isTrigger: boolean;
  officialSlug: string | null;
  speaker: string | null;
  position: string | null;
  institutionAbbr: string | null;
  url: string | null;
  outlets: string[];
  provenance: Provenance | null;
}

export interface IssueDetail {
  issue: IssueBase;
  /** null when the issue exists but has no snapshot in this edition. */
  snapshot: IssueRow | null;
  analysis: string[];
  dos: string[];
  donts: string[];
  history: VmPoint[];
  recommendations: IssueRecommendation[];
  articles: IssueArticle[];
  clusters: IssueCluster[];
  statements: IssueStatement[];
  /** Totals of the whole statement register for this issue (not just the listed ones). */
  statementCounts: Record<Alignment, number>;
  /** Edition each curated section comes from: the latest one ≤ the selected edition that has it (null: none has). */
  curated: { recommendations: string | null; clusters: string | null; statements: string | null };
}

/** Max key articles / statements listed in the detail (layer 3 stays scannable). */
const ARTICLE_LIMIT = 12;
const STATEMENT_LIMIT = 8;
/** Articles count as evidence for an edition when published in the 7 days up to it. */
const ARTICLE_WINDOW_DAYS = 7;

/** Everything /isu/[key] shows. Returns null when the issue key does not exist. */
export async function getIssueDetail(date: string, key: string, db: Sql = defaultSql): Promise<IssueDetail | null> {
  const [issue] = await db<IssueBase[]>`
    select key, name, short_name, kind, responsible_kl from issues where key = ${key}`;
  if (!issue) return null;

  const [recDate, clusterDate, statementDate] = await Promise.all([
    latestEditionWith("recommendations", date, db),
    latestEditionWith("clusters", date, db),
    latestEditionWith("statements", date, db),
  ]);
  const [snapRows, texts, history, recommendations, articles, clusters, statements, counts] = await Promise.all([
    snapshots(db, date, key),
    db<{ analysis: unknown; dos: unknown; donts: unknown }[]>`
      select analysis, dos, donts from issue_snapshots where edition_date = ${date} and issue_key = ${key}`,
    db<VmPoint[]>`
      select edition_date as date, vm, level from (
        select edition_date, vm, level from issue_snapshots
        where issue_key = ${key} and edition_date <= ${date}
        order by edition_date desc limit 30
      ) h order by date`,
    db<IssueRecommendation[]>`
      select id, product, kind, priority, priority_label, timing, action, actors, kpi, goal, channel, risk, provenance
      from recommendations
      where edition_date = ${recDate} and issue_key = ${key}
      order by case product when 'daily' then 1 when 'media_summary' then 2 when 'topic' then 3 when 'statement_map' then 4 else 5 end,
               priority, sort_order, id`,
    db<IssueArticle[]>`
      select id, title, url, outlet, published_at, sentiment, bullets, provenance
      from articles
      where issue_key = ${key} and is_key
        and (published_at is null
             or (published_at < (${date}::date + 1)::timestamp at time zone 'Asia/Jakarta'
                 and published_at >= (${date}::date - ${ARTICLE_WINDOW_DAYS}::int)::timestamp at time zone 'Asia/Jakarta'))
      order by published_at desc nulls last, id
      limit ${ARTICLE_LIMIT}`,
    db<IssueCluster[]>`
      select key, name, scope, "window", share_pct, score, positive_narrative, critical_narrative, provenance
      from clusters
      where edition_date = ${clusterDate} and issue_key = ${key}
      order by share_pct desc nulls last, name`,
    // Statements belong to an issue through the edition's statement-map brief for that topic.
    db<IssueStatement[]>`
      select st.no, st.date, st.summary, st.alignment, st.is_new, st.is_trigger, st.official_slug,
             coalesce(o.name, st.speaker_name) as speaker,
             coalesce(o.position, st.speaker_position) as position,
             st.institution_abbr, st.url, st.outlets, st.provenance
      from statements st
      left join officials o on o.slug = st.official_slug
      where st.edition_date = ${statementDate}
        and exists (select 1 from briefs b where b.edition_date = st.edition_date
                    and b.kind = 'statement_map' and b.topic_key = ${key})
      order by st.is_trigger desc, st.is_new desc,
               case st.alignment when 'menekan' then 1 when 'perlu_diselaraskan' then 2 when 'netral' then 3 else 4 end,
               st.no
      limit ${STATEMENT_LIMIT}`,
    db<{ alignment: Alignment; n: number }[]>`
      select st.alignment, count(*)::int as n
      from statements st
      where st.edition_date = ${statementDate}
        and exists (select 1 from briefs b where b.edition_date = st.edition_date
                    and b.kind = 'statement_map' and b.topic_key = ${key})
      group by st.alignment`,
  ]);

  const statementCounts: Record<Alignment, number> = { sejalan: 0, perlu_diselaraskan: 0, menekan: 0, netral: 0 };
  for (const c of counts) statementCounts[c.alignment] = c.n;

  const t = texts[0];
  return {
    issue,
    snapshot: snapRows[0] ? toIssueRow(snapRows[0]) : null,
    analysis: stringList(t?.analysis),
    dos: stringList(t?.dos),
    donts: stringList(t?.donts),
    history,
    recommendations,
    articles: articles.map((a) => ({ ...a, bullets: stringList(a.bullets) })),
    clusters,
    statements,
    statementCounts,
    curated: { recommendations: recDate, clusters: clusterDate, statements: statementDate },
  };
}

/** jsonb string arrays from seed/pipeline: keep only non-empty strings. */
export function stringList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "") : [];
}

export interface VmExampleRecord {
  name: string;
  date: string;
  vm: number | null;
  provenance: unknown;
}

/** Highest-VM issue of the newest pipeline edition whose snapshot stores its VM components (/panduan worked example). */
export async function getVmExample(db: Sql = defaultSql): Promise<VmExampleRecord | null> {
  const [r] = await db<VmExampleRecord[]>`
    select i.name, s.edition_date as date, s.vm::float8 as vm, s.provenance
    from issue_snapshots s
    join issues i on i.key = s.issue_key
    where s.provenance ? 'viral_index'
    order by s.edition_date desc, s.vm desc nulls last
    limit 1`;
  return r ?? null;
}
