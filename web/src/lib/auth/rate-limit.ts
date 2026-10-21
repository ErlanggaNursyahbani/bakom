import "server-only";
import { sql } from "../db";

/** Login throttling backed by login_attempts (survives restarts, works across instances). */
export const LOGIN_WINDOW_SEC = 15 * 60;
export const MAX_FAILS_PER_EMAIL = 5;
export const MAX_FAILS_PER_IP = 20;

/**
 * Reserve an attempt for each key before checking the credential. The row goes in as a failure
 * first and the budget is counted afterwards, so concurrent requests see each other and a burst
 * can never get more than `max` guesses per window. Returns the reserved row ids, or null (with
 * the reservation dropped, so retries while locked don't extend the lock) when a key is over budget.
 */
export async function reserveAttempt(limits: Record<string, number>): Promise<number[] | null> {
  const keys = Object.keys(limits);
  const rows = await sql<{ id: number }[]>`
    insert into login_attempts (key, success) select unnest(${keys}::text[]), false returning id`;
  const ids = rows.map((r) => r.id);
  const counts = await sql<{ key: string; fails: number }[]>`
    select key, count(*)::int as fails from login_attempts
    where key = any(${keys}) and not success and ts > now() - make_interval(secs => ${LOGIN_WINDOW_SEC})
    group by key`;
  if (counts.some((c) => c.fails > limits[c.key])) {
    await sql`delete from login_attempts where id = any(${ids})`;
    return null;
  }
  return ids;
}

/** Turn a reservation into a success (a failure needs nothing: it was recorded as one). */
export async function settleAttempt(ids: number[], success: boolean): Promise<void> {
  if (!success) return;
  await sql`update login_attempts set success = true where id = any(${ids})`;
  await sql`delete from login_attempts where ts < now() - interval '1 day'`;
}

export function emailKey(email: string): string {
  return `email:${email.trim().toLowerCase()}`;
}

export function ipKey(ip: string | null): string | null {
  return ip ? `ip:${ip}` : null;
}
