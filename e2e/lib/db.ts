import postgres from "postgres";
import { e2eDatabaseUrl } from "./env";

/** Test-database connection (one small pool per worker). bigint comes back as string — wrap in Number(). */
export const sql = postgres(e2eDatabaseUrl(), { max: 2, idle_timeout: 5, onnotice: () => {} });

export async function latestEdition(): Promise<string | null> {
  const [row] = await sql<{ date: string }[]>`select to_char(max(date), 'YYYY-MM-DD') as date from editions`;
  return row?.date ?? null;
}

export async function briefStatus(id: string): Promise<{ status: string; approvedBy: string | null } | null> {
  const [row] = await sql<{ status: string; approved_by: string | null }[]>`
    select status, approved_by from briefs where id = ${id}`;
  return row ? { status: row.status, approvedBy: row.approved_by } : null;
}

export async function auditCount(action: string, targetId: string, actorId?: string): Promise<number> {
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from audit_log
    where action = ${action} and target_id = ${targetId}
      and (${actorId ?? null}::uuid is null or actor_id = ${actorId ?? null}::uuid)`;
  return row.n;
}
