import "server-only";
import { sql } from "../db";

/** Login throttling backed by login_attempts (survives restarts, works across instances). */
export const LOGIN_WINDOW_SEC = 15 * 60;
export const MAX_FAILS_PER_EMAIL = 5;
export const MAX_FAILS_PER_IP = 20;

export async function recordLoginAttempt(keys: string[], success: boolean): Promise<void> {
  for (const key of keys) {
    await sql`insert into login_attempts (key, success) values (${key}, ${success})`;
  }
  if (success) await sql`delete from login_attempts where ts < now() - interval '1 day'`;
}

/** True when any key has reached its failure budget within the window. */
export async function isLoginRateLimited(email: string, ip: string | null): Promise<boolean> {
  const rows = await sql<{ key: string; fails: number }[]>`
    select key, count(*)::int as fails
    from login_attempts
    where key = any(${[emailKey(email), ipKey(ip)].filter(Boolean) as string[]})
      and not success
      and ts > now() - make_interval(secs => ${LOGIN_WINDOW_SEC})
    group by key`;
  return rows.some((r) =>
    r.key.startsWith("email:") ? r.fails >= MAX_FAILS_PER_EMAIL : r.fails >= MAX_FAILS_PER_IP,
  );
}

export function emailKey(email: string): string {
  return `email:${email.trim().toLowerCase()}`;
}

export function ipKey(ip: string | null): string | null {
  return ip ? `ip:${ip}` : null;
}
