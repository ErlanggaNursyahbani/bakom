import { sql } from "./db";

/**
 * Removes every e2e user (`e2e-…@bakom.test`). Users the append-only audit_log points at can't be deleted
 * (FK ON DELETE RESTRICT), so those are deactivated instead, after their sessions and briefs are removed.
 */
export async function cleanupE2eUsers(): Promise<void> {
  const ids = sql`select id from users where email like 'e2e-%@bakom.test'`;
  await sql`delete from sessions where user_id in (${ids})`;
  await sql`delete from briefs where created_by in (${ids})`;
  await sql`
    delete from users u where u.email like 'e2e-%@bakom.test'
      and not exists (select 1 from audit_log a where a.actor_id = u.id)`;
  await sql`update users set active = false, updated_at = now() where email like 'e2e-%@bakom.test' and active`;
}
