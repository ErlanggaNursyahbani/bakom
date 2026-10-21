import { afterAll, describe, expect, it } from "vitest";
import { requireEnv } from "../../scripts/env";

// writeAudit goes through the app pool (the `sql` proxy in lib/db): point it at bakom_test first.
process.env.DATABASE_URL = requireEnv("TEST_DATABASE_URL");
const { writeAudit, verifyAuditChain } = await import("@/lib/audit");
const { sql } = await import("@/lib/db");

afterAll(() => sql.end());

describe("writeAudit through the app pool (bakom_test)", () => {
  // Regression: a plain writeAudit once ran without a transaction, so the advisory lock was released
  // at once and parallel appends forked the chain (rejected by the 004 trigger).
  it("serialises parallel writers on the shared pool", async () => {
    await Promise.all(Array.from({ length: 12 }, (_, i) => writeAudit({ actorId: null, action: "test.parallel", meta: { i }, ip: null })));
    expect((await verifyAuditChain()).ok).toBe(true);
  });

  it("writes inside a business transaction and rolls back with it", async () => {
    const marker = `tx-${Date.now()}`;
    await expect(
      sql.begin(async (tx) => {
        await writeAudit({ actorId: null, action: "test.event", targetId: marker, ip: null }, tx);
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");
    expect(await sql`select 1 from audit_log where target_id = ${marker}`).toHaveLength(0);
  });
});
