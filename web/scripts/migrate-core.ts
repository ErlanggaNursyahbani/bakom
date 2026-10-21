import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Sql } from "../src/lib/db-core";

/**
 * Apply db/migrations/NNN_name.sql in filename order, each in its own transaction,
 * tracked in schema_migrations. An applied file whose checksum changed is an error.
 */
export async function migrate(sql: Sql, dir: string, log: (m: string) => void = () => {}): Promise<string[]> {
  await sql`
    create table if not exists schema_migrations (
      name text primary key,
      checksum text not null,
      applied_at timestamptz not null default now()
    )`;
  const files = (await readdir(dir)).filter((f) => /^\d{3}_[\w-]+\.sql$/.test(f)).sort();
  const applied = new Map(
    (await sql<{ name: string; checksum: string }[]>`select name, checksum from schema_migrations`).map((r) => [
      r.name,
      r.checksum,
    ]),
  );
  const done: string[] = [];
  for (const file of files) {
    const body = await readFile(path.join(dir, file), "utf8");
    const checksum = createHash("sha256").update(body).digest("hex");
    const prev = applied.get(file);
    if (prev) {
      if (prev !== checksum) throw new Error(`Migrasi ${file} sudah diterapkan tetapi isinya berubah. Buat file migrasi baru.`);
      continue;
    }
    await sql.begin(async (tx) => {
      await tx.unsafe(body);
      await tx`insert into schema_migrations (name, checksum) values (${file}, ${checksum})`;
    });
    log(`applied ${file}`);
    done.push(file);
  }
  return done;
}
