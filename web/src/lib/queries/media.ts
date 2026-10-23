import "server-only";
import { sql } from "@/lib/db";
import {
  orderScopes,
  type ArticleRow,
  type ChronologyCell,
  type ClusterRow,
  type DayValue,
  type IssueSentimentRow,
  type OutletRow,
  socialWatch,
  type SocialPlatformCount,
  type SocialPostRow,
  type SocialWatch,
} from "@/components/media/model";
import type { LiveWindow } from "@/lib/live";

/** Media scopes of the clusters and outlet stats shown (umum first); each comes from its own (fallback) edition. */
export async function listMediaScopes(clusterDate: string | null, outletDate: string | null = clusterDate): Promise<string[]> {
  const rows = await sql<{ scope: string }[]>`
    select scope from clusters where edition_date = ${clusterDate}
    union
    select scope from outlet_stats where edition_date = ${outletDate}`;
  return orderScopes(rows.map((r) => r.scope));
}

export async function listClusters(date: string | null, scope: string): Promise<ClusterRow[]> {
  return sql<ClusterRow[]>`
    select key, name, scope, issue_key, "window", share_pct, score, positive_narrative, critical_narrative, provenance
    from clusters
    where edition_date = ${date} and scope = ${scope}
    order by score desc nulls last, name`;
}

export async function listOutlets(date: string | null, scope: string): Promise<OutletRow[]> {
  return sql<OutletRow[]>`
    select s.outlet, m.type, s.articles, s.score, s.volume_rank, s.note, s.provenance
    from outlet_stats s
    left join media_outlets m on m.name = s.outlet
    where s.edition_date = ${date} and s.scope = ${scope}
    order by s.volume_rank nulls last, s.outlet`;
}

/** How far back key articles of an edition reach (the MBG summary covers 30 days). */
const KEY_ARTICLE_WINDOW_DAYS = 31;

/**
 * Key articles around an edition: is_key, published in the window ending at the edition day (WIB).
 * `clusterScope` comes from the edition's clusters so the page can split by media scope.
 */
export async function listKeyArticles(date: string): Promise<ArticleRow[]> {
  return sql<ArticleRow[]>`
    select a.id, a.title, a.url, a.outlet, a.published_at, a.sentiment, a.category, a.bullets,
           a.issue_key, a.cluster_key, c.scope as cluster_scope, a.provenance
    from articles a
    left join clusters c on c.edition_date = ${date} and c.key = a.cluster_key
    where a.is_key
      and a.published_at >= (${date}::date - ${KEY_ARTICLE_WINDOW_DAYS - 1}::int)::timestamp at time zone 'Asia/Jakarta'
      and a.published_at < (${date}::date + 1)::timestamp at time zone 'Asia/Jakarta'
    order by a.published_at desc, a.id`;
}

export interface SeriesWindow {
  points: Map<string, DayValue[]>;
  labels: Map<string, { label: string | null; unit: string | null; note: string | null }>;
}

/** Daily points (WIB day) of the given series for the `days` days ending at the edition day. */
export async function getSeriesWindow(keys: string[], date: string, days: number): Promise<SeriesWindow> {
  const [rows, meta] = await Promise.all([
    sql<{ seriesKey: string; day: string; value: number }[]>`
      select series_key, to_char(ts at time zone 'Asia/Jakarta', 'YYYY-MM-DD') as day, value
      from series
      where series_key = any(${keys})
        and value is not null
        and ts >= (${date}::date - ${days - 1}::int)::timestamp at time zone 'Asia/Jakarta'
        and ts < (${date}::date + 1)::timestamp at time zone 'Asia/Jakarta'
      order by ts`,
    sql<
      {
        seriesKey: string;
        label: string | null;
        unit: string | null;
        note: string | null;
      }[]
    >`
      select series_key, label, unit, note from series_meta where series_key = any(${keys})`,
  ]);
  const points = new Map<string, DayValue[]>();
  for (const r of rows) points.set(r.seriesKey, [...(points.get(r.seriesKey) ?? []), { day: r.day, value: r.value }]);
  return { points, labels: new Map(meta.map((m) => [m.seriesKey, m])) };
}

/** Most recent edition that has media clusters or outlets (for the empty-edition link). */
export async function latestMediaEdition(): Promise<string | null> {
  const [r] = await sql<{ d: string | null }[]>`
    select greatest((select max(edition_date) from clusters), (select max(edition_date) from outlet_stats)) as d`;
  return r?.d ?? null;
}

/**
 * Pipeline articles per issue in the window with their sentiment labels (`interim` = not labelled by Jev).
 * Server-only; callers ran requireUser().
 */
export async function listIssueSentiment(w: LiveWindow): Promise<IssueSentimentRow[]> {
  return sql<IssueSentimentRow[]>`
    select a.issue_key as key, coalesce(i.short_name, i.name) as label, count(*)::int as total,
           count(*) filter (where a.sentiment = 'positif')::int as pos,
           count(*) filter (where a.sentiment = 'netral')::int as neu,
           count(*) filter (where a.sentiment = 'negatif')::int as neg,
           count(*) filter (where a.sentiment is not null and coalesce(a.provenance->'label'->>'model', '') not like 'jev%')::int as interim
    from articles a join issues i on i.key = a.issue_key
    where a.source like 'pipeline:%' and a.published_at >= ${w.from} and a.published_at < ${w.to}
    group by 1, 2`;
}

/**
 * Pipeline articles per issue per news day in the window. An article at t belongs to the news day ending at the
 * next 07.00 WIB, (t WIB + 17 h)::date; the running day's articles past 07.00 still count for `lastDay`.
 */
export async function listIssueChronology(w: LiveWindow, lastDay: string): Promise<ChronologyCell[]> {
  return sql<ChronologyCell[]>`
    select a.issue_key, coalesce(i.short_name, i.name) as label,
           to_char(least(((a.published_at at time zone 'Asia/Jakarta') + interval '17 hours')::date, ${lastDay}::date), 'YYYY-MM-DD') as date,
           count(*)::int as articles
    from articles a join issues i on i.key = a.issue_key
    where a.source like 'pipeline:%' and a.published_at >= ${w.from} and a.published_at < ${w.to}
    group by 1, 2, 3`;
}

/** Social posts (Apify: X, Facebook, YouTube, Threads, TikTok, Instagram) published in the window: counts per platform and the top posts by
 * engagement (likes + comments + shares). Empty table or window -> total 0 (the page keeps SourcePending). */
export async function getSocialWatch(w: LiveWindow, top: number): Promise<SocialWatch> {
  const [platforms, posts] = await Promise.all([
    sql<SocialPlatformCount[]>`
      select platform, count(*)::int as posts, count(issue_key)::int as tagged
      from social_posts where published_at >= ${w.from} and published_at < ${w.to}
      group by platform`,
    sql<SocialPostRow[]>`
      select p.id::int, p.platform, p.url, p.text, p.author_handle, p.author_verified, p.published_at,
             p.likes::float8, p.comments::float8, p.shares::float8, p.views::float8, p.issue_key,
             coalesce(i.short_name, i.name) as issue_label
      from social_posts p left join issues i on i.key = p.issue_key
      where p.published_at >= ${w.from} and p.published_at < ${w.to}
      order by coalesce(p.likes, 0) + coalesce(p.comments, 0) + coalesce(p.shares, 0) desc, p.published_at desc, p.id desc
      limit ${top}`,
  ]);
  return socialWatch(platforms, posts);
}
