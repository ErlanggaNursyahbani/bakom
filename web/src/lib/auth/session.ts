import "server-only";
import { cookies } from "next/headers";
import { sql } from "../db";
import { SESSION_DEFAULTS, sessionSchema } from "../admin/settings-form";
import { env } from "../env";
import { hashSessionToken, newSessionToken } from "./crypto";

/** Idle and absolute limits from the "session" setting (/admin/pengaturan); defaults when unset or invalid. */
export function sessionLimits(setting: unknown): { idleMs: number; absoluteMs: number } {
  const parsed = sessionSchema.safeParse(setting);
  const v = parsed.success ? parsed.data : SESSION_DEFAULTS;
  return { idleMs: v.idleMinutes * 60_000, absoluteMs: v.absoluteHours * 3_600_000 };
}

/** A session that passed the password step but not MFA yet. */
export const PENDING_TIMEOUT_MS = 10 * 60 * 1000;
const TOUCH_INTERVAL_MS = 60 * 1000;

/** The __Host- name is used (and the only one read) whenever cookies are Secure, so a sibling
 *  subdomain can't plant a plain `bakom_session` and log the victim into the attacker's account. */
export const SESSION_COOKIE_SECURE = "__Host-bakom_session";
export const SESSION_COOKIE_DEV = "bakom_session";

function cookieSecure(): boolean {
  const e = env();
  if (e.COOKIE_SECURE) return e.COOKIE_SECURE === "true";
  return e.NODE_ENV === "production";
}

function cookieName(): string {
  return cookieSecure() ? SESSION_COOKIE_SECURE : SESSION_COOKIE_DEV;
}

export type Role = "admin" | "user";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  mfaEnabled: boolean;
  active: boolean;
  /** Signed in with a temporary password set by an admin: must change it before anything else. */
  mustChangePassword: boolean;
}

export interface Session {
  tokenHash: string;
  mfaVerified: boolean;
  createdAt: Date;
  expiresAt: Date;
  user: SessionUser;
}

interface Meta {
  ip?: string | null;
  userAgent?: string | null;
}

/** Create a session row and set the cookie. Only callable from server actions / route handlers. */
export async function createSession(userId: string, mfaVerified: boolean, meta: Meta = {}): Promise<void> {
  const token = newSessionToken();
  const [setting] = await sql<{ value: unknown }[]>`select value from settings where key = 'session'`;
  const ttl = mfaVerified ? sessionLimits(setting?.value).absoluteMs : PENDING_TIMEOUT_MS;
  const expiresAt = new Date(Date.now() + ttl);
  await sql`
    insert into sessions (token_hash, user_id, mfa_verified, expires_at, ip, user_agent)
    values (${hashSessionToken(token)}, ${userId}, ${mfaVerified}, ${expiresAt}, ${meta.ip ?? null},
            ${meta.userAgent?.slice(0, 400) ?? null})`;
  const jar = await cookies();
  jar.set(cookieName(), token, {
    httpOnly: true,
    secure: cookieSecure(),
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

async function readToken(): Promise<string | null> {
  const jar = await cookies();
  return jar.get(cookieName())?.value ?? null;
}

/** Validate the cookie's session against the DB; enforces idle + absolute timeouts. */
export async function validateSession(): Promise<Session | null> {
  const token = await readToken();
  if (!token || token.length > 128) return null;
  const tokenHash = hashSessionToken(token);
  const [row] = await sql<
    {
      mfaVerified: boolean;
      createdAt: Date;
      lastSeenAt: Date;
      expiresAt: Date;
      userId: string;
      email: string;
      name: string;
      role: Role;
      mfaEnabled: boolean;
      active: boolean;
      mustChangePassword: boolean;
      sessionSetting: unknown;
    }[]
  >`
    select s.mfa_verified, s.created_at, s.last_seen_at, s.expires_at,
           u.id as user_id, u.email, u.name, u.role, u.mfa_enabled, u.active, u.must_change_password,
           (select value from settings where key = 'session') as session_setting
    from sessions s join users u on u.id = s.user_id
    where s.token_hash = ${tokenHash}`;
  if (!row) return null;
  const now = Date.now();
  // Limits are re-read on every request, so lowering them in /admin/pengaturan applies to open sessions too.
  const { idleMs, absoluteMs } = sessionLimits(row.sessionSetting);
  const expired =
    row.expiresAt.getTime() <= now ||
    (row.mfaVerified && now - row.createdAt.getTime() > absoluteMs) ||
    now - row.lastSeenAt.getTime() > idleMs ||
    !row.active;
  if (expired) {
    await sql`delete from sessions where token_hash = ${tokenHash}`;
    return null;
  }
  if (now - row.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
    await sql`update sessions set last_seen_at = now() where token_hash = ${tokenHash}`;
  }
  return {
    tokenHash,
    mfaVerified: row.mfaVerified,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    user: {
      id: row.userId,
      email: row.email,
      name: row.name,
      role: row.role,
      mfaEnabled: row.mfaEnabled,
      active: row.active,
      mustChangePassword: row.mustChangePassword,
    },
  };
}

/**
 * Replace the current session with a fresh token (privilege change, e.g. after MFA).
 * Prevents session fixation. Server actions / route handlers only.
 */
export async function rotateSession(current: Session, mfaVerified: boolean, meta: Meta = {}): Promise<void> {
  await sql`delete from sessions where token_hash = ${current.tokenHash}`;
  await createSession(current.user.id, mfaVerified, meta);
}

/** Revoke the current session and clear the cookie. Server actions / route handlers only. */
export async function revokeCurrentSession(): Promise<void> {
  const token = await readToken();
  if (token) await sql`delete from sessions where token_hash = ${hashSessionToken(token)}`;
  const jar = await cookies();
  jar.delete(SESSION_COOKIE_SECURE);
  jar.delete(SESSION_COOKIE_DEV);
}

/** Revoke every session of a user (role change, deactivation, password/MFA reset). */
export async function revokeUserSessions(userId: string, exceptTokenHash?: string): Promise<void> {
  if (exceptTokenHash) {
    await sql`delete from sessions where user_id = ${userId} and token_hash <> ${exceptTokenHash}`;
  } else {
    await sql`delete from sessions where user_id = ${userId}`;
  }
}
