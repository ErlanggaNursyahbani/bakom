import { createHash } from "node:crypto";
import type { Sql, TxSql } from "./db-core";

/** Audit hash chain: pure helpers + DB append/verify. No `server-only` so scripts/tests can import it. */

export const GENESIS_HASH = "0".repeat(64);

export interface AuditFields {
  ts: Date;
  actorId: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  meta: Record<string, unknown>;
  ip: string | null;
}

/** JSON with sorted object keys, so jsonb round-trips hash identically. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(",")}}`;
}

export function computeAuditHash(prevHash: string, f: AuditFields): string {
  const payload = canonicalJson([
    prevHash,
    f.ts.toISOString(),
    f.actorId,
    f.action,
    f.targetType,
    f.targetId,
    f.meta,
    f.ip,
  ]);
  return createHash("sha256").update(payload).digest("hex");
}

export interface ChainRow extends AuditFields {
  id: number;
  prevHash: string;
  hash: string;
}

/** Returns the id of the first broken row, or null when the chain is intact. */
export function findChainBreak(rows: ChainRow[], startPrevHash = GENESIS_HASH): number | null {
  let prev = startPrevHash;
  for (const row of rows) {
    if (row.prevHash !== prev || computeAuditHash(prev, row) !== row.hash) return row.id;
    prev = row.hash;
  }
  return null;
}

// ---------------------------------------------------------------------------
// DB operations (connection passed in so scripts and tests can use them too)
// ---------------------------------------------------------------------------

export interface AuditEntry {
  actorId: string | null;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  meta?: Record<string, unknown>;
  ip?: string | null;
}

const AUDIT_LOCK_KEY = 4_206_942; // pg_advisory_xact_lock key serializing chain appends

/** Append one entry to the chain in its own transaction. Returns its hash. */
export async function appendAudit(db: Sql, entry: AuditEntry): Promise<string> {
  return (await db.begin((tx) => appendAuditInTx(tx, entry))) as string;
}

/**
 * Append inside the caller's transaction, so the entry commits or rolls back with the business
 * change. The chain lock is held until that transaction ends: call it as the last statement.
 * Must get a real transaction: without one the xact lock is released at once and appends race.
 */
export async function appendAuditInTx(tx: TxSql, entry: AuditEntry): Promise<string> {
  await tx`select pg_advisory_xact_lock(${AUDIT_LOCK_KEY})`;
  const [last] = await tx<{ hash: string }[]>`select hash from audit_log order by id desc limit 1`;
  const prevHash = last?.hash ?? GENESIS_HASH;
  const fields: AuditFields = {
    ts: new Date(),
    actorId: entry.actorId,
    action: entry.action,
    targetType: entry.targetType ?? null,
    targetId: entry.targetId ?? null,
    meta: entry.meta ?? {},
    ip: entry.ip ?? null,
  };
  const hash = computeAuditHash(prevHash, fields);
  await tx`
    insert into audit_log (ts, actor_id, action, target_type, target_id, meta, ip, prev_hash, hash)
    values (${fields.ts}, ${fields.actorId}, ${fields.action}, ${fields.targetType}, ${fields.targetId},
            ${tx.json(fields.meta as never)}, ${fields.ip}, ${prevHash}, ${hash})`;
  return hash;
}

const VERIFY_BATCH = 5000;

/** Verify the whole chain, streaming it in batches so memory stays flat as the log grows. */
export async function verifyAuditChain(db: Sql): Promise<{ ok: boolean; brokenAt: number | null; checked: number }> {
  let prev = GENESIS_HASH;
  let checked = 0;
  let brokenAt: number | null = null;
  const cursor = db<ChainRow[]>`
    select id, ts, actor_id, action, target_type, target_id, meta, ip, prev_hash, hash
    from audit_log order by id`.cursor(VERIFY_BATCH);
  for await (const rows of cursor) {
    brokenAt = findChainBreak(rows, prev);
    checked += rows.length;
    if (brokenAt !== null) break;
    prev = rows[rows.length - 1].hash;
  }
  return { ok: brokenAt === null, brokenAt, checked };
}
