import "server-only";
import { createSql, type Sql } from "./db-core";
import { cachedQuery, clearQueryCache } from "./query-cache";
import { env } from "./env";

export type { Sql, TxSql } from "./db-core";

const globalForDb = globalThis as unknown as { __bakomSql?: Sql };

/**
 * Shared Postgres pool (porsager `postgres`). Reused across hot reloads in dev.
 *
 * - Result columns are camelCased (`edition_date` -> `editionDate`).
 * - `sql(obj)` / `sql(obj, 'col')` helpers take camelCase keys and write snake_case columns.
 * - `numeric` and `bigint` parse to JS numbers; `date` stays a 'YYYY-MM-DD' string.
 * - `timestamptz` parses to a JS Date (UTC instant).
 *
 * Usage: `const rows = await sql<{ key: string; vm: number | null }[]>\`select ...\``
 * Transactions: `await sql.begin(async (tx) => { await tx\`...\` })`
 */
export function getSql(): Sql {
  if (!globalForDb.__bakomSql) {
    globalForDb.__bakomSql = createSql(env().DATABASE_URL);
  }
  return globalForDb.__bakomSql;
}

/** Tagged-template proxy so callers can just `import { sql } from "@/lib/db"`. */
export const sql: Sql = new Proxy((() => undefined) as unknown as Sql, {
  apply(_target, _this, args) {
    const run = getSql() as unknown as (...a: unknown[]) => unknown;
    // On Vercel, or anywhere BAKOM_QUERY_CACHE_SECONDS is set (the iMac server).
    return process.env.VERCEL || process.env.BAKOM_QUERY_CACHE_SECONDS ? cachedQuery(run, args) : run(...args);
  },
  get(_target, prop) {
    const real = getSql() as unknown as Record<PropertyKey, unknown>;
    if (prop === "begin") clearQueryCache(); // a transaction may write
    const value = real[prop];
    return typeof value === "function" ? (value as (...a: unknown[]) => unknown).bind(real) : value;
  },
});
