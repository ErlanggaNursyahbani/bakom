import postgres from "postgres";

/**
 * Connection factory shared by the app (src/lib/db.ts), scripts (migrate/seed)
 * and integration tests. No `server-only` import so scripts can use it.
 */
export function createSql(url: string, opts: { max?: number } = {}) {
  return postgres(url, {
    max: opts.max ?? 10,
    idle_timeout: 30,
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
