import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { can, type Capability } from "./capabilities";
import { demoNoLogin } from "./demo";
import { validateSession, type Session, type SessionUser } from "./session";

export type { Session, SessionUser } from "./session";
export { can, type Capability, type Role } from "./capabilities";

/**
 * Current session (validated against DB, memoized per request). May be a pre-MFA session.
 * Demo mode (lib/auth/demo.ts) treats every real session as MFA-verified: demo logins skip MFA.
 */
export const getSession = cache(async (): Promise<Session | null> => {
  const session = await validateSession();
  if (!session || !demoNoLogin()) return session;
  return { ...session, mfaVerified: true, user: { ...session.user, mfaEnabled: true, mustChangePassword: false } };
});

/** Where a user with a temporary password is sent until they change it. */
export const PASSWORD_CHANGE_PATH = "/profil?wajib=sandi";

/**
 * Fully authenticated user (password + MFA). Redirects otherwise:
 * no session -> /login, MFA not enrolled -> /setup-mfa, MFA not verified -> /login/mfa,
 * temporary password -> /profil (only /profil and its actions pass `allowTemporaryPassword`).
 * Call it in EVERY page, server action and route handler that touches data — the proxy only
 * checks that a cookie exists.
 */
export async function requireUser(opts: { allowTemporaryPassword?: boolean } = {}): Promise<SessionUser> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.user.mfaEnabled) redirect("/setup-mfa");
  if (!session.mfaVerified) redirect("/login/mfa");
  if (session.user.mustChangePassword && !opts.allowTemporaryPassword) redirect(PASSWORD_CHANGE_PATH);
  return session.user;
}

/**
 * requireUser() + capability check (lib/auth/capabilities.ts). Without it the page or action does not exist
 * for this user: 404. Use in every page and server action that needs more than `lihat_modul`.
 */
export async function requireCapability(cap: Capability): Promise<SessionUser> {
  const user = await requireUser();
  if (!can(user, cap)) notFound();
  return user;
}

/** For route handlers: returns the user or null (respond 401/403/404 yourself instead of redirecting). */
export async function getApiUser(opts: { capability?: Capability } = {}): Promise<SessionUser | null> {
  const session = await getSession();
  if (!session || !session.mfaVerified || !session.user.mfaEnabled || session.user.mustChangePassword) return null;
  if (!can(session.user, opts.capability ?? "lihat_modul")) return null;
  return session.user;
}
