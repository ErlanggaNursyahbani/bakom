import "server-only";
import type { AvatarImages } from "@/components/ui/Avatar";
import { sql as defaultSql, type Sql } from "@/lib/db";
import { listEditions } from "@/lib/edition";
import { liveWindow, mentionSentiment, rankMentions, type LiveWindow } from "@/lib/live";
import type { IssueDrivers } from "@/components/issues/model";

/**
 * Live layer: pipeline (RSS/GDELT) articles in the selected edition's window. Server-only; callers ran requireUser().
 * Article sentiment is only read by officialNewsSentiment() (interim Claude labels until Jev lands).
 */

/** The selected edition's article window (last 24 h when it is the latest edition). */
export async function getLiveWindow(date: string): Promise<LiveWindow> {
  const editions = await listEditions();
  return liveWindow(date, editions[0]?.date ?? null);
}

const inWindow = (db: Sql, w: LiveWindow) =>
  db`a.source like 'pipeline:%' and a.published_at >= ${w.from} and a.published_at < ${w.to}`;

export interface LiveArticle {
  id: number;
  title: string;
  url: string | null;
  outlet: string | null;
  publishedAt: Date | null;
}

export interface LiveIssueGroup {
  key: string;
  label: string;
  /** All of the issue's articles in the window (only the newest few are listed). */
  total: number;
  articles: LiveArticle[];
}

/** Newest articles per issue, issues with the most articles first. */
export async function listLiveByIssue(w: LiveWindow, perIssue: number, db: Sql = defaultSql): Promise<LiveIssueGroup[]> {
  const rows = await db<(LiveArticle & { issueKey: string; label: string; total: number })[]>`
    select id, title, url, outlet, published_at, issue_key, label, total from (
      select a.id, a.title, a.url, a.outlet, a.published_at, a.issue_key, coalesce(i.short_name, i.name) as label,
             row_number() over (partition by a.issue_key order by a.published_at desc, a.id desc) as n,
             count(*) over (partition by a.issue_key)::int as total
      from articles a join issues i on i.key = a.issue_key
      where ${inWindow(db, w)}
    ) x
    where n <= ${perIssue}
    order by total desc, label, n`;
  const groups = new Map<string, LiveIssueGroup>();
  for (const { issueKey, label, total, ...a } of rows) {
    const g = groups.get(issueKey) ?? { key: issueKey, label, total, articles: [] };
    groups.set(issueKey, { ...g, articles: [...g.articles, a] });
  }
  return [...groups.values()];
}

/** Newest articles of one issue in the window, plus how many there are in total. */
export async function listLiveIssueArticles(
  key: string,
  w: LiveWindow,
  limit: number,
  db: Sql = defaultSql,
): Promise<{ total: number; articles: LiveArticle[] }> {
  const rows = await db<(LiveArticle & { total: number })[]>`
    select a.id, a.title, a.url, a.outlet, a.published_at, count(*) over ()::int as total
    from articles a
    where a.issue_key = ${key} and ${inWindow(db, w)}
    order by a.published_at desc, a.id desc
    limit ${limit}`;
  return {
    total: rows[0]?.total ?? 0,
    articles: rows.map((r) => ({ id: r.id, title: r.title, url: r.url, outlet: r.outlet, publishedAt: r.publishedAt })),
  };
}

const HEADLINES = 3;
const TOP_OUTLETS = 3;

/**
 * What moved one issue: its unique (title, outlet) articles in the window vs the same length before it,
 * the outlets that carried it most, and the headlines most outlets ran (newest first on ties).
 */
export async function getIssueDrivers(key: string, w: LiveWindow, db: Sql = defaultSql): Promise<IssueDrivers> {
  const prevFrom = new Date(w.from.getTime() - (w.to.getTime() - w.from.getTime()));
  const unique = db`
    select distinct on (lower(a.title), lower(coalesce(a.outlet, ''))) a.title, a.url, a.outlet, a.published_at
    from articles a
    where a.issue_key = ${key} and a.source like 'pipeline:%' and a.published_at >= ${prevFrom} and a.published_at < ${w.to}
    order by lower(a.title), lower(coalesce(a.outlet, '')), a.published_at, a.id`;
  const [[counts], topOutlets, headlines] = await Promise.all([
    db<{ articles: number; prevArticles: number; outlets: number }[]>`
      with u as (${unique})
      select count(*) filter (where published_at >= ${w.from})::int as articles,
             count(*) filter (where published_at < ${w.from})::int as prev_articles,
             count(distinct outlet) filter (where published_at >= ${w.from})::int as outlets
      from u`,
    db<{ outlet: string; articles: number }[]>`
      with u as (${unique})
      select outlet, count(*)::int as articles from u
      where published_at >= ${w.from} and outlet is not null
      group by outlet order by articles desc, outlet limit ${TOP_OUTLETS}`,
    db<IssueDrivers["headlines"]>`
      with u as (${unique})
      select (array_agg(title order by published_at desc))[1] as title,
             (array_agg(url order by published_at desc))[1] as url,
             (array_agg(outlet order by published_at desc))[1] as outlet,
             count(distinct outlet)::int as outlets
      from u where published_at >= ${w.from}
      group by lower(title) order by outlets desc, max(published_at) desc limit ${HEADLINES}`,
  ]);
  return { articles: counts?.articles ?? 0, prevArticles: counts?.prevArticles ?? 0, outlets: counts?.outlets ?? 0, topOutlets, headlines };
}

export interface OutletVolume {
  /** Pipeline articles in the window (all outlets). */
  total: number;
  /** Of those, articles matched to an issue. */
  tagged: number;
  outlets: { outlet: string; articles: number }[];
}

/** Article count per outlet in the window, biggest first. */
export async function getOutletVolume(w: LiveWindow, limit: number, db: Sql = defaultSql): Promise<OutletVolume> {
  const [[totals], outlets] = await Promise.all([
    db<{ total: number; tagged: number }[]>`
      select count(*)::int as total, count(a.issue_key)::int as tagged from articles a where ${inWindow(db, w)}`,
    db<{ outlet: string; articles: number }[]>`
      select a.outlet, count(*)::int as articles
      from articles a
      where ${inWindow(db, w)} and a.outlet is not null
      group by a.outlet
      order by articles desc, a.outlet
      limit ${limit}`,
  ]);
  return { total: totals?.total ?? 0, tagged: totals?.tagged ?? 0, outlets };
}

export interface OfficialMention extends AvatarImages {
  slug: string;
  name: string;
  position: string | null;
  institutionAbbr: string | null;
  mentions: number;
}

/**
 * Officials ranked by the number of window articles whose title or snippet names them
 * (case-insensitive, whole words; rank prefixes optional). `scanned` = articles searched.
 */
export async function rankOfficialMentions(
  w: LiveWindow,
  limit: number,
  db: Sql = defaultSql,
): Promise<{ scanned: number; officials: OfficialMention[] }> {
  const [officials, texts] = await Promise.all([
    db<Omit<OfficialMention, "mentions">[]>`
      select o.slug, o.name, o.position, o.institution_abbr, o.avatar_path, i.logo_path
      from officials o left join institutions i on i.abbr = o.institution_abbr`,
    db<{ text: string }[]>`
      select a.title || ' ' || coalesce(a.snippet, '') as text from articles a where ${inWindow(db, w)}`,
  ]);
  return {
    scanned: texts.length,
    officials: rankMentions(
      officials,
      texts.map((t) => t.text),
    ).slice(0, limit),
  };
}

/** Days of labelled articles behind an official's live news sentiment (the interim labels are sparse per day). */
export const MENTION_SENTIMENT_DAYS = 7;

/**
 * An official's net news sentiment from labelled pipeline articles naming them, over the
 * MENTION_SENTIMENT_DAYS days up to the edition window's end. Labels are the interim one-shot Claude ones.
 */
export async function officialNewsSentiment(name: string, date: string, db: Sql = defaultSql) {
  const w = await getLiveWindow(date);
  const from = new Date(w.to.getTime() - MENTION_SENTIMENT_DAYS * 24 * 60 * 60 * 1000);
  const rows = await db<{ text: string; sentiment: string; jev: boolean }[]>`
    select a.title || ' ' || coalesce(a.snippet, '') as text, a.sentiment,
           coalesce(a.provenance->'label'->>'model', '') like 'jev%' as jev
    from articles a
    where ${inWindow(db, { from, to: w.to })} and a.sentiment is not null`;
  return mentionSentiment(name, rows);
}
