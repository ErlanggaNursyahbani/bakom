import "server-only";
import { sql } from "@/lib/db";
import type { ArticleSentiment } from "@/components/media/model";
import {
  KEYWORD_STOPWORDS,
  OFFICIAL_PORTAL_PATTERN,
  pickKeywords,
  wordStartPattern,
  type EvidenceFilter,
} from "@/components/media/topic";
import type { LiveWindow } from "@/lib/live";

/**
 * Media & Social Watch queries over pipeline articles (and social_posts counts): evidence-wall filters, the hottest
 * title keywords and Analyze Topic. Server-only; callers ran requireUser().
 */

// SQL fragments are built per query (the pool behind `sql` is created lazily).
const pipeline = () => sql`a.source like 'pipeline:%'`;
const isPortal = () => sql`coalesce(a.outlet, '') ~* ${OFFICIAL_PORTAL_PATTERN}`;
/** Jev labels only (interim one-shot or keyword labels are left out of the topic net). */
const isJev = () => sql`coalesce(a.provenance->'label'->>'model', '') like 'jev%'`;

function filterSql(f: EvidenceFilter) {
  if (f === "berita") return sql`not (${isPortal()})`;
  if (f === "portal") return isPortal();
  if (f === "pro") return sql`a.sentiment = 'positif'`;
  if (f === "kontra") return sql`a.sentiment = 'negatif'`;
  return sql`true`;
}

export interface EvidenceItem {
  id: number;
  title: string;
  url: string | null;
  outlet: string | null;
  publishedAt: Date | null;
  sentiment: ArticleSentiment | null;
  issueKey: string;
  issueLabel: string;
}

export interface Evidence {
  counts: Record<EvidenceFilter, number>;
  items: EvidenceItem[];
}

/** Articles per issue on the wall, so one busy issue cannot fill it. */
const WALL_PER_ISSUE = 2;

/**
 * Evidence wall: issue-tagged pipeline articles in the window, with the count behind every filter chip and the
 * newest `limit` items of the chosen filter (at most two per issue).
 */
export async function listEvidence(w: LiveWindow, filter: EvidenceFilter, limit: number): Promise<Evidence> {
  const base = sql`${pipeline()} and a.issue_key is not null and a.published_at >= ${w.from} and a.published_at < ${w.to}`;
  const [[c], items] = await Promise.all([
    sql<Record<EvidenceFilter, number>[]>`
      select count(*)::int as semua,
             count(*) filter (where not (${isPortal()}))::int as berita,
             count(*) filter (where ${isPortal()})::int as portal,
             count(*) filter (where a.sentiment = 'positif')::int as pro,
             count(*) filter (where a.sentiment = 'negatif')::int as kontra
      from articles a where ${base}`,
    sql<EvidenceItem[]>`
      select id, title, url, outlet, published_at, sentiment, issue_key, issue_label from (
        select a.id, a.title, a.url, a.outlet, a.published_at, a.sentiment, a.issue_key,
               coalesce(i.short_name, i.name) as issue_label,
               row_number() over (partition by a.issue_key order by a.published_at desc, a.id desc) as n
        from articles a join issues i on i.key = a.issue_key
        where ${base} and ${filterSql(filter)}
      ) t
      where n <= ${WALL_PER_ISSUE}
      order by published_at desc, id desc
      limit ${limit}`,
  ]);
  return { counts: c, items };
}

/** Bigrams read before picking (pickKeywords skips overlapping ones). */
const KEYWORD_CANDIDATES = 40;

/**
 * The hottest title keywords of the window: the most frequent two-word phrases in the headlines of issue-tagged
 * pipeline articles (outlet suffix " - Outlet" removed, numbers and function words skipped), counted once per article.
 */
export async function listHotKeywords(w: LiveWindow, max: number): Promise<string[]> {
  const rows = await sql<{ phrase: string; articles: number }[]>`
    with t as (
      select a.id, lower(regexp_replace(a.title, '\\s+[-|–]\\s+[^-|–]+$', '')) as title
      from articles a
      where ${pipeline()} and a.issue_key is not null and a.published_at >= ${w.from} and a.published_at < ${w.to}
    ), w as (
      select t.id, x.w, x.ord from t, unnest(regexp_split_to_array(t.title, '[^a-z0-9]+')) with ordinality x(w, ord)
    ), b as (
      select id, w as a, lead(w) over (partition by id order by ord) as b from w
    )
    select a || ' ' || b as phrase, count(distinct id)::int as articles
    from b
    where length(a) >= 3 and length(b) >= 3 and a !~ '^[0-9]+$' and b !~ '^[0-9]+$'
      and a <> all(${KEYWORD_STOPWORDS}::text[]) and b <> all(${KEYWORD_STOPWORDS}::text[])
    group by 1
    order by 2 desc, 1
    limit ${KEYWORD_CANDIDATES}`;
  return pickKeywords(rows, max);
}

export interface TopicStatement {
  id: number;
  date: string | null;
  speaker: string | null;
  institution: string | null;
  summary: string;
  alignment: string;
}

export interface TopicIssue {
  key: string;
  label: string;
  articles: number;
  vm: number | null;
  vmDate: string | null;
}

const TOP_OUTLETS = 5;
const TOP_ISSUES = 5;
const LATEST = 6;
const STATEMENTS = 4;

export interface TopicLatest {
  id: number;
  title: string;
  url: string | null;
  outlet: string | null;
  publishedAt: Date | null;
  sentiment: ArticleSentiment | null;
  issueKey: string | null;
  issueLabel: string | null;
}

/**
 * Analyze Topic: every pipeline article in the window whose title or snippet has a word starting with each term,
 * then its Jev net, outlets, issues (VM from the latest snapshot on or before `date`), newest items, matching
 * statements of the latest register, and matching social posts per platform (counts only, no citizen text).
 */
export async function analyzeTopic(w: LiveWindow, terms: string[], date: string) {
  const patterns = terms.map(wordStartPattern);
  const hit = (text: ReturnType<typeof pipeline>) => sql`${text} ~* all(${patterns}::text[])`;
  const matched = sql`${pipeline()} and a.published_at >= ${w.from} and a.published_at < ${w.to}
    and ${hit(sql`(a.title || ' ' || coalesce(a.snippet, ''))`)}`;

  const [[totals], outlets, issues, latest, statements, social] = await Promise.all([
    sql<{ articles: number; labelled: number; pos: number; neg: number }[]>`
      select count(*)::int as articles,
             count(*) filter (where a.sentiment is not null and ${isJev()})::int as labelled,
             count(*) filter (where a.sentiment = 'positif' and ${isJev()})::int as pos,
             count(*) filter (where a.sentiment = 'negatif' and ${isJev()})::int as neg
      from articles a where ${matched}`,
    sql<{ outlet: string; articles: number }[]>`
      select a.outlet, count(*)::int as articles from articles a
      where ${matched} and a.outlet is not null
      group by 1 order by 2 desc, 1 limit ${TOP_OUTLETS}`,
    sql<TopicIssue[]>`
      select m.key, m.label, m.articles, s.vm::float8 as vm, to_char(s.edition_date, 'YYYY-MM-DD') as vm_date
      from (
        select a.issue_key as key, coalesce(i.short_name, i.name) as label, count(*)::int as articles
        from articles a join issues i on i.key = a.issue_key
        where ${matched}
        group by 1, 2 order by 3 desc, 2 limit ${TOP_ISSUES}
      ) m
      left join lateral (
        select edition_date, vm from issue_snapshots
        where issue_key = m.key and edition_date <= ${date}::date and vm is not null
        order by edition_date desc limit 1
      ) s on true
      order by m.articles desc, m.label`,
    sql<TopicLatest[]>`
      select a.id, a.title, a.url, a.outlet, a.published_at, a.sentiment, a.issue_key,
             coalesce(i.short_name, i.name) as issue_label
      from articles a left join issues i on i.key = a.issue_key
      where ${matched}
      order by a.published_at desc, a.id desc limit ${LATEST}`,
    sql<(TopicStatement & { registerDate: string; total: number })[]>`
      with reg as (select max(edition_date) as d from statements where edition_date <= ${date}::date),
      m as (
        select s.* from statements s, reg
        where s.edition_date = reg.d
          and ${hit(sql`concat_ws(' ', s.summary, s.subtopic, s.cluster, s.speaker_name, s.speaker_position, s.institution_abbr)`)}
      )
      select m.id::int, to_char(m.date, 'YYYY-MM-DD') as date, coalesce(o.name, m.speaker_name) as speaker,
             m.institution_abbr as institution, m.summary, m.alignment,
             to_char(m.edition_date, 'YYYY-MM-DD') as register_date, count(*) over ()::int as total
      from m left join officials o on o.slug = m.official_slug
      order by m.is_trigger desc, m.date desc nulls last, m.no
      limit ${STATEMENTS}`,
    sql<{ platform: string; posts: number; matched: number }[]>`
      select p.platform, count(*)::int as posts,
             count(*) filter (where ${hit(sql`coalesce(p.text, '')`)})::int as matched
      from social_posts p
      where p.published_at >= ${w.from} and p.published_at < ${w.to}
      group by 1`,
  ]);
  const [register] = await (statements.length
    ? Promise.resolve([{ d: statements[0].registerDate }])
    : sql<{ d: string | null }[]>`select to_char(max(edition_date), 'YYYY-MM-DD') as d from statements where edition_date <= ${date}::date`);
  return {
    ...totals,
    outlets,
    issues,
    latest,
    registerDate: register?.d ?? null,
    statements: statements.map((s): TopicStatement => ({
      id: s.id,
      date: s.date,
      speaker: s.speaker,
      institution: s.institution,
      summary: s.summary,
      alignment: s.alignment,
    })),
    statementsTotal: statements[0]?.total ?? 0,
    socialInWindow: social.reduce((n, p) => n + p.posts, 0),
    social: social
      .filter((p) => p.matched > 0)
      .map((p) => ({ platform: p.platform, posts: p.matched }))
      .sort((a, b) => b.posts - a.posts || a.platform.localeCompare(b.platform)),
  };
}

export type TopicResult = Awaited<ReturnType<typeof analyzeTopic>>;
