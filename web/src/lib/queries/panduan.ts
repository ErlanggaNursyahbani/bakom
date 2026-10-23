import "server-only";
import type { EditionLine } from "@/components/panduan/model";
import { sql as defaultSql, type Sql } from "@/lib/db";

/** Knowledge Management (/panduan) reads. Server-only; callers ran requireUser(). */

/** The newest Siaga snapshot with a measured kontra (highest VM that day): the "Contoh membaca" example. */
export async function getLevelExample(db: Sql = defaultSql) {
  const [row] = await db<{ name: string; date: string; vm: number; kontraPct: number }[]>`
    select coalesce(i.short_name, i.name) as name, s.edition_date as date, s.vm, s.kontra_pct
    from issue_snapshots s join issues i on i.key = s.issue_key
    where s.level = 'siaga' and s.vm is not null and s.kontra_pct is not null
    order by s.edition_date desc, s.vm desc
    limit 1`;
  return row ?? null;
}

/** Editions newest first with what one sentence needs (cover sentence, else the top issue and the Tinggi count). */
export function listEditionLines(limit: number, db: Sql = defaultSql): Promise<EditionLine[]> {
  return db<EditionLine[]>`
    select e.date, not (e.provenance ? 'pipeline') as curated, e.cover_sentence, e.headline,
           t.name as top_name, t.vm as top_vm,
           (select count(*)::int from issue_snapshots s where s.edition_date = e.date and s.tier = 'red') as tinggi,
           (select count(*)::int from issue_snapshots s where s.edition_date = e.date and s.vm is not null) as issues
    from editions e
    left join lateral (
      select coalesce(i.short_name, i.name) as name, s.vm from issue_snapshots s join issues i on i.key = s.issue_key
      where s.edition_date = e.date and s.vm is not null order by s.vm desc limit 1
    ) t on true
    order by e.date desc
    limit ${limit}`;
}

/** Source documents the stored records cite (provenance.pdf), with how many records and which editions. */
export function listSourceDocs(db: Sql = defaultSql) {
  return db<{ file: string; records: number; first: string; last: string }[]>`
    select file, count(*)::int as records, min(d) as first, max(d) as last from (
      select provenance->>'pdf' as file, date as d from editions
      union all select provenance->>'pdf', edition_date from issue_snapshots
      union all select provenance->>'pdf', edition_date from recommendations
      union all select provenance->>'pdf', edition_date from statements
      union all select provenance->>'pdf', edition_date from official_sentiment
      union all select provenance->>'pdf', edition_date from outlet_stats
      union all select provenance->>'pdf', edition_date from clusters
      union all select provenance->>'pdf', edition_date from program_snapshots
      union all select provenance->>'pdf', edition_date from kl_topic_edges
      union all select b.provenance->>'pdf', b.edition_date from briefs b where b.provenance ? 'pdf'
    ) x
    where file is not null
    group by file
    order by min(d), file`;
}
