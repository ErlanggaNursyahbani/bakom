import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { validateSession, type Session, type SessionUser } from "./session";

export type { Session, SessionUser, Role } from "./session";

/** Current session (validated against DB, memoized per request). May be a pre-MFA session. */
export const getSession = cache(async (): Promise<Session | null> => validateSession());

/**
 * Fully authenticated user (password + MFA). Redirects otherwise:
 * no session -> /login, MFA not enrolled -> /setup-mfa, MFA not verified -> /login/mfa.
 * Call it in EVERY page, server action and route handler that touches data — the proxy only
 * checks that a cookie exists.
 */
export async function requireUser(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.user.mfaEnabled) redirect("/setup-mfa");
  if (!session.mfaVerified) redirect("/login/mfa");
  return session.user;
}

/** requireUser() + role check; non-admins get a 404 (the area does not exist for them). */
export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "admin") notFound();
  return user;
}

/** For route handlers: returns the user or null (respond 401/403 yourself instead of redirecting). */
export async function getApiUser(opts: { admin?: boolean } = {}): Promise<SessionUser | null> {
  const session = await getSession();
  if (!session || !session.mfaVerified || !session.user.mfaEnabled) return null;
  if (opts.admin && session.user.role !== "admin") return null;
  return session.user;
}
