import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { REPO_DIR, requireEnv } from "../../scripts/env";
import { migrate } from "../../scripts/migrate-core";
import { appendAudit, appendAuditInTx, verifyAuditChain } from "@/lib/audit-core";
import { createSql } from "@/lib/db-core";
import { DEFAULT_VIRAL_CALIBRATION } from "@/lib/viral";

const sql = createSql(requireEnv("TEST_DATABASE_URL"), { max: 2 });
afterAll(() => sql.end());

describe("schema (bakom_test)", () => {
  it("migrations are idempotent", async () => {
    expect(await migrate(sql, path.join(REPO_DIR, "db", "migrations"))).toEqual([]);
  });

  it("ships default Viral Meter thresholds as version 1", async () => {
    const [row] = await sql<{ value: { tierRedMin: number }; version: number }[]>`
      select value, version from settings where key = 'viral_meter'`;
    expect(row.value.tierRedMin).toBe(72);
    expect(row.version).toBeGreaterThanOrEqual(1);
  });

  it("ships the Viral Meter calibration the code mirrors (migration 015)", async () => {
    const [row] = await sql<{ value: unknown }[]>`select value from settings where key = 'viral_calibration'`;
    expect(row.value).toEqual(DEFAULT_VIRAL_CALIBRATION);
  });

  it("converts numeric/date columns to JS numbers/strings and columns to camelCase", async () => {
    const [row] = await sql<{ someNum: number; someDate: string }[]>`
      select 91.9::numeric as some_num, '2026-10-20'::date as some_date`;
    expect(row).toEqual({ someNum: 91.9, someDate: "2026-10-20" });
  });
});

describe("audit_log", () => {
  it("appends a verifiable hash chain, including concurrent writers", async () => {
    await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        appendAudit(sql, { actorId: null, action: "test.event", targetType: "test", targetId: String(i), meta: { i, nested: { b: 1, a: 2 } } }),
      ),
    );
    const result = await verifyAuditChain(sql);
    expect(result.ok).toBe(true);
    const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from audit_log`;
    expect(result.checked).toBe(n); // streamed in batches, every row checked
  });

  it("an entry written inside a transaction rolls back with it", async () => {
    const marker = `rollback-${Date.now()}`;
    await expect(
      sql.begin(async (tx) => {
        await appendAuditInTx(tx, { actorId: null, action: "test.event", targetId: marker });
        throw new Error("business change failed");
      }),
    ).rejects.toThrow("business change failed");
    const rows = await sql`select 1 from audit_log where target_id = ${marker}`;
    expect(rows).toHaveLength(0);
    expect((await verifyAuditChain(sql)).ok).toBe(true);
  });

  it("is append-only: UPDATE, DELETE and TRUNCATE are rejected", async () => {
    await expect(sql`update audit_log set action = 'x' where id = (select min(id) from audit_log)`).rejects.toThrow(/append-only/);
    await expect(sql`delete from audit_log`).rejects.toThrow(/append-only/);
    await expect(sql`truncate audit_log`).rejects.toThrow(/append-only/);
  });

  it("rejects a row that does not link to the chain head (004)", async () => {
    await expect(sql`
      insert into audit_log (ts, action, prev_hash, hash)
      values (now(), 'test.forged', ${"0".repeat(64)}, ${"f".repeat(64)})`).rejects.toThrow(/chain head/);
    expect((await verifyAuditChain(sql)).ok).toBe(true);
  });
});
