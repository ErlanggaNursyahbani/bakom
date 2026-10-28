import postgres from "postgres";

/**
 * Connection factory shared by the app (src/lib/db.ts), scripts (migrate/seed)
 * and integration tests. No `server-only` import so scripts can use it.
 */
export function createSql(url: string, opts: { max?: number } = {}) {
  // Supabase's session pooler (port 5432) allows only ~15 clients in total; serverless needs the transaction pooler
  // (port 6543), which cannot hold prepared statements.
  const txPooler = !!process.env.VERCEL && /\.pooler\.supabase\.com:5432\//.test(url);
  return postgres(txPooler ? url.replace(":5432/", ":6543/") : url, {
    prepare: !txPooler,
    // No pipelining through the transaction pooler: it leaves pipelined queries hanging whenever a page runs more
    // parallel queries than `max` connections. Extra queries wait in postgres.js for a free connection instead.
    ...({ max_pipeline: txPooler ? 1 : 100 } as object), // a real option, missing from postgres.js's typings
    // On Vercel every serverless instance has its own pool; release idle connections fast. 5, not 2: the shell runs
    // 4 queries in parallel, and with fewer connections postgres.js pipelines them on one connection, which the
    // transaction pooler leaves hanging (server side "active, ClientRead" for minutes, the page never loads).
    max: opts.max ?? (process.env.VERCEL ? 5 : 10),
    idle_timeout: process.env.VERCEL ? 10 : 30,
    connect_timeout: 10,
    onnotice: () => {},
    // Column names only (snake_case <-> camelCase). JSON values are NOT transformed.
    transform: { column: { from: postgres.toCamel, to: postgres.fromCamel } },
    types: {
      numeric: {
        to: 1700,
        from: [1700],
        serialize: (x: unknown) => String(x),
        parse: (x: string) => Number.parseFloat(x),
      },
      bigint: {
        to: 20,
        from: [20],
        serialize: (x: unknown) => String(x),
        parse: (x: string) => Number(x),
      },
      date: {
        to: 1082,
        from: [1082],
        serialize: (x: unknown) => (x instanceof Date ? x.toISOString().slice(0, 10) : String(x)),
        parse: (x: string) => x,
      },
    },
  });
}

export type Sql = ReturnType<typeof createSql>;
/** The `tx` handed to `sql.begin(async (tx) => …)`. Keys mirror the custom `types` above. */
export type TxSql = postgres.TransactionSql<{ numeric: number; bigint: number; date: string }>;
