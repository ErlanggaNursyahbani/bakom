import "server-only";
import { sql } from "@/lib/db";
import type { Role } from "@/lib/auth/capabilities";
import { visibleStatuses, type DailyItem, type DailyKind } from "@/lib/reports/daily";

// A function, not a constant: building the fragment at import opens the pool (env()) during `next build`.
const columns = () => sql`id, kind, edition_date, status, filename, size_bytes, narrative_source, created_at, published_at`;

/** Reports of the newest `days` edition dates this user may see (Viewer: published only). */
export async function listDailyReports(user: { role: Role }, days = 7): Promise<DailyItem[]> {
  const statuses = visibleStatuses(user);
  return sql<DailyItem[]>`
    select ${columns()} from generated_reports
    where status = any(${statuses})
      and edition_date in (select distinct edition_date from generated_reports where status = any(${statuses})
                           order by edition_date desc limit ${days})
    order by edition_date desc, kind`;
}

/** The published reports of one edition date, by kind (the Overview buttons follow the header's date). */
export async function publishedOn(date: string): Promise<Partial<Record<DailyKind, DailyItem>>> {
  const rows = await sql<DailyItem[]>`
    select ${columns()} from generated_reports where status = 'published' and edition_date = ${date}`;
  return Object.fromEntries(rows.map((r) => [r.kind, r]));
}

export interface DailyPdf extends DailyItem {
  pdf: Uint8Array;
}

/** One report with its PDF: by date (any status; the caller checks canSeeDaily), or date null = newest published. */
export async function getDailyPdf(kind: DailyKind, date: string | null): Promise<DailyPdf | null> {
  const [row] = date
    ? await sql<DailyPdf[]>`select ${columns()}, pdf from generated_reports where kind = ${kind} and edition_date = ${date}`
    : await sql<DailyPdf[]>`
        select ${columns()}, pdf from generated_reports
        where kind = ${kind} and status = 'published' order by edition_date desc limit 1`;
  return row ?? null;
}
