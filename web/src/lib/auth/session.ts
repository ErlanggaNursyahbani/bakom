import "server-only";
import { cookies } from "next/headers";
import { sql } from "../db";
import { env } from "../env";
import { hashSessionToken, newSessionToken } from "./crypto";

export const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
export const ABSOLUTE_TIMEOUT_MS = 12 * 60 * 60 * 1000;
/** A session that passed the password step but not MFA yet. */
export const PENDING_TIMEOUT_MS = 10 * 60 * 1000;
const TOUCH_INTERVAL_MS = 60 * 1000;

/** Both names are recognised; the __Host- one is used whenever cookies are Secure. */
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
  const ttl = mfaVerified ? ABSOLUTE_TIMEOUT_MS : PENDING_TIMEOUT_MS;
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
  return jar.get(SESSION_COOKIE_SECURE)?.value ?? jar.get(SESSION_COOKIE_DEV)?.value ?? null;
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
    }[]
  >`
    select s.mfa_verified, s.created_at, s.last_seen_at, s.expires_at,
           u.id as user_id, u.email, u.name, u.role, u.mfa_enabled, u.active
    from sessions s join users u on u.id = s.user_id
    where s.token_hash = ${tokenHash}`;
  if (!row) return null;
  const now = Date.now();
  const expired = row.expiresAt.getTime() <= now || now - row.lastSeenAt.getTime() > IDLE_TIMEOUT_MS || !row.active;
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

/** Housekeeping: drop expired rows (safe to call from a cron / health page). */
export async function pruneSessions(): Promise<number> {
  const rows = await sql`
    delete from sessions
    where expires_at <= now() or last_seen_at < now() - make_interval(secs => ${IDLE_TIMEOUT_MS / 1000})
    returning 1`;
  return rows.length;
}
