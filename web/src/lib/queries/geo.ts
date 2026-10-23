import "server-only";
import { sql as defaultSql, type Sql } from "@/lib/db";
import { geoLayers, type GeoArticle, type GeoLayer } from "@/lib/geo/mentions";
import type { LiveWindow } from "@/lib/live";

export interface ProvinceMapData {
  /** Pipeline articles scanned in the window. */
  scanned: number;
  /** "Semua isu" first, then one layer per hot issue that has located articles. */
  layers: GeoLayer[];
}

/**
 * Province map for the window (CONTRACT: /panduan "Skor peta provinsi"). `hot` = the issues offered as layer chips,
 * hottest first; an issue without a single located article is left out. Server-only; callers ran requireUser().
 */
export async function getProvinceMap(
  w: LiveWindow,
  hot: readonly { key: string; label: string }[],
  db: Sql = defaultSql,
): Promise<ProvinceMapData> {
  const [articles, issues] = await Promise.all([
    db<GeoArticle[]>`
      select a.id, a.title, a.snippet, a.url, a.outlet, a.published_at, a.issue_key, a.sentiment,
             coalesce(a.provenance->'label'->>'model', '') like 'jev%' as jev
      from articles a
      where a.source like 'pipeline:%' and a.published_at >= ${w.from} and a.published_at < ${w.to}`,
    db<{ key: string; label: string }[]>`select key, coalesce(short_name, name) as label from issues`,
  ]);
  const [all, ...rest] = geoLayers(articles, issues, hot);
  return { scanned: articles.length, layers: [all, ...rest.filter((l) => l.located > 0)] };
}
