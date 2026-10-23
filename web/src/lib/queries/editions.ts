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
