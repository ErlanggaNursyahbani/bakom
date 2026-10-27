import "server-only";
import { sql as defaultSql, type Sql } from "@/lib/db";

/**
 * Curated sections (loaded from the client's PDFs) that a page falls back on when the selected edition
 * lacks them, e.g. a pipeline edition that only has issue snapshots.
 */
export type CuratedSection =
  | "statements"
  | "official_sentiment"
  | "clusters"
  | "outlet_stats"
  | "program_snapshots"
  | "recommendations"
  /** "Arahan P1" on Hari Ini (CONTRACT §4). */
  | "arahan"
  /** editions.summary / editions.findings. */
  | "findings";

function editionsWith(db: Sql, section: CuratedSection) {
  switch (section) {
    case "arahan":
      return db`select edition_date as d from recommendations
                where product = 'daily' and kind = 'arahan_ringkas' and priority = 'P1'`;
    case "findings":
      return db`select date as d from editions
                where summary is not null or (jsonb_typeof(findings) = 'array' and jsonb_array_length(findings) > 0)`;
    default:
      return db`select edition_date as d from ${db(section)}`;
  }
}

/** Most recent edition on or before `date` that has data for `section`; null when no such edition exists. */
export async function latestEditionWith(section: CuratedSection, date: string, db: Sql = defaultSql): Promise<string | null> {
  const [r] = await db<{ d: string | null }[]>`select max(d) as d from (${editionsWith(db, section)}) s where d <= ${date}`;
  return r?.d ?? null;
}

/** An edition day for the top-bar date picker: curated (from the client's PDFs) or pipeline (Viral Meter only). */
export interface EditionDay {
  date: string;
  kind: "curated" | "pipeline";
}

/** Every closed edition (D closes D 07.00 WIB), newest first. Pipeline-created editions carry a `pipeline` key in their provenance. */
export async function listEditionDays(db: Sql = defaultSql): Promise<EditionDay[]> {
  return db<EditionDay[]>`
    select date, case when provenance ? 'pipeline' then 'pipeline' else 'curated' end as kind
    from editions where date + time '07:00' <= (now() at time zone 'Asia/Jakarta') order by date desc`;
}

/**
 * Editions shown as "Edisi lengkap" in the calendar: all three daily PDFs (daily, media, mbg) are
 * published, and the Daily Brief's windows (build_daily.py) hold data from every source: ≥ 1 RSS article and
 * ≥ 1 GDELT/Google News article in the news window (D-1 07.00, D 07.00] WIB, ≥ 1 Apify social post in the
 * 48-hour social window (D-2 07.00, D 07.00]. Only days with three published PDFs are probed (reports are
 * pruned after 90 days), each probe an index range scan that stops at the first hit.
 */
export async function listCompleteDays(db: Sql = defaultSql): Promise<string[]> {
  const rows = await db<{ date: string }[]>`
    with pdf as (
      select edition_date as date, (edition_date + time '07:00') at time zone 'Asia/Jakarta' as t
      from generated_reports where status = 'published'
      group by edition_date having count(distinct kind) = 3
    )
    select date from pdf
    where exists (select 1 from articles where source = 'pipeline:rss'
                  and published_at > t - interval '24 hours' and published_at <= t)
      and exists (select 1 from articles where source in ('pipeline:gdelt', 'pipeline:gnews')
                  and published_at > t - interval '24 hours' and published_at <= t)
      and exists (select 1 from social_posts where published_at > t - interval '48 hours' and published_at <= t)`;
  return rows.map((r) => r.date);
}
