import "server-only";
import { headers } from "next/headers";
import { sql, type TxSql } from "./db";
import { appendAudit, appendAuditInTx, verifyAuditChain as verifyChain } from "./audit-core";

/**
 * Append-only, hash-chained audit log.
 * Write one entry for every login, sensitive page read, edit, approve, publish, download, role change.
 * Action names are '<area>.<verb>'. Known ones are listed in AuditAction; new ones are allowed.
 */
export type AuditAction =
  | "auth.login"
  | "auth.login_failed"
  | "auth.locked"
  | "auth.mfa_enrolled"
  | "auth.mfa_verified"
  | "auth.mfa_failed"
  | "auth.logout"
  | "auth.password_changed"
  | "view.page"
  | "brief.create"
  | "brief.edit"
  | "brief.submit"
  | "brief.approve"
  | "brief.reject"
  | "brief.publish"
  | "brief.download"
  | "user.create"
  | "user.update"
  | "user.role_change"
  | "user.deactivate"
  | "user.mfa_reset"
  | "settings.update"
  | (string & {});

export interface WriteAuditInput {
  actorId: string | null;
  action: AuditAction;
  targetType?: string | null;
  targetId?: string | null;
  meta?: Record<string, unknown>;
  /** Defaults to the current request's client IP. */
  ip?: string | null;
}

/**
 * Client IP of the current request, or null outside a request. Uses the LAST x-forwarded-for hop
 * (the one our reverse proxy appended); earlier hops are client-controlled and spoofable.
 */
export async function requestIp(): Promise<string | null> {
  try {
    const h = await headers();
    return h.get("x-forwarded-for")?.split(",").at(-1)?.trim() || h.get("x-real-ip") || null;
  } catch {
    return null;
  }
}

/**
 * Write an audit entry from a server component, server action or route handler. Pass `tx` to
 * write it inside that transaction, as its last statement, so the change and its entry commit together.
 */
export async function writeAudit(entry: WriteAuditInput, tx?: TxSql): Promise<void> {
  const ip = entry.ip !== undefined ? entry.ip : await requestIp();
  if (tx) await appendAuditInTx(tx, { ...entry, ip });
  else await appendAudit(sql, { ...entry, ip });
}

/** Shorthand for sensitive page reads: writeAudit({ action: 'view.page', ... }). */
export async function auditView(actorId: string, page: string, meta: Record<string, unknown> = {}): Promise<void> {
  await writeAudit({ actorId, action: "view.page", targetType: "page", targetId: page, meta });
}

export function verifyAuditChain() {
  return verifyChain(sql);
}
