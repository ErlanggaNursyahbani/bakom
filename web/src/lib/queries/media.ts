import "server-only";
import { sql } from "@/lib/db";
import { orderScopes, type ArticleRow, type ClusterRow, type DayValue, type OutletRow } from "@/components/media/model";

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
