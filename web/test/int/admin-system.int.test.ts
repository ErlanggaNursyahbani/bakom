import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { requireEnv } from "../../scripts/env";
import { appendAudit } from "@/lib/audit-core";
import { parseAuditFilter } from "@/lib/admin/audit-filter";

// The query module uses the app pool (DATABASE_URL): point it at bakom_test before importing it.
process.env.DATABASE_URL = requireEnv("TEST_DATABASE_URL");
const q = await import("@/lib/queries/admin");
const { sql } = await import("@/lib/db");

const tag = randomUUID().slice(0, 8);
const flow = `test-flow-${tag}`;
let userId = "";

beforeAll(async () => {
  const [u] = await sql<{ id: string }[]>`
    insert into users (email, name, role, password_hash) values (${`admin-int-${tag}@bakom.test`}, 'Uji Admin', 'viewer', 'x')
    returning id`;
  userId = u.id;
  await appendAudit(sql, { actorId: null, action: "user.create", targetType: "user", targetId: userId, meta: { tag } });
  await appendAudit(sql, { actorId: userId, action: "auth.login", meta: { tag } });
  await appendAudit(sql, { actorId: userId, action: "brief.publish", targetType: "brief", targetId: `b-${tag}`, meta: {} });
  await sql`insert into pipeline_runs (flow, started_at, finished_at, status, rows_in, rows_out)
            values (${flow}, now() - interval '2 hours', now() - interval '110 minutes', 'ok', 10, 9),
                   (${flow}, now() - interval '1 hour', now() - interval '50 minutes', 'failed', 5, 0)`;
  await sql`update pipeline_runs set error = 'boom' where flow = ${flow} and status = 'failed'`;
});

afterAll(async () => {
  await sql`delete from pipeline_runs where flow = ${flow}`;
  await sql.end();
});

describe("admin queries (bakom_test)", () => {
  it("filters the audit log by actor, action group, target and date", async () => {
    const byActor = parseAuditFilter({ actor: userId });
    expect(await q.auditCount(byActor)).toBe(2);
    const rows = await q.auditPage(parseAuditFilter({ actor: userId, action: "brief.*" }), 0);
    expect(rows.map((r) => r.action)).toEqual(["brief.publish"]);
    expect(rows[0].actorEmail).toBe(`admin-int-${tag}@bakom.test`);
    expect(await q.auditCount(parseAuditFilter({ target: `b-${tag}` }))).toBe(1);
    expect(await q.auditCount(parseAuditFilter({ target: "%" }))).toBe(0); // LIKE wildcards are literal
    expect(await q.auditCount(parseAuditFilter({ actor: userId, from: "2000-01-01", to: "2000-01-02" }))).toBe(0);
    expect((await q.auditExportRows(byActor)).length).toBe(2);
    const entry = await q.auditEntry(rows[0].id);
    expect(entry?.hash).toBe(rows[0].hash);
  });

  it("reports a temporary password until the user changes it", async () => {
    expect((await q.myAccount(userId)).temporaryPassword).toBe(false);
    await sql`update users set must_change_password = true where id = ${userId}`;
    expect((await q.myAccount(userId)).temporaryPassword).toBe(true);
    await sql`update users set must_change_password = false where id = ${userId}`;
    expect((await q.myAccount(userId)).temporaryPassword).toBe(false);
  });

  it("lists user activity done by or to the user", async () => {
    const acts = await q.userActivity(userId);
    expect(acts.map((a) => a.action)).toContain("user.create");
    expect(acts.map((a) => a.action)).toContain("brief.publish");
  });

  it("returns the latest run per flow with 24h failures and recent errors", async () => {
    const run = (await q.latestRunsPerFlow()).find((f) => f.flow === flow);
    expect(run).toMatchObject({ status: "failed", failures24h: 1, rowsIn: 5, error: "boom" });
    expect(run?.lastOkAt).toBeInstanceOf(Date);
    expect((await q.recentErrors(50)).some((e) => e.name === flow && e.message === "boom")).toBe(true);
  });

  it("reads the last chain verification result", async () => {
    await appendAudit(sql, { actorId: userId, action: "audit.verify", meta: { ok: false, brokenAt: 7, checked: 9 } });
    expect(await q.lastChainCheck()).toMatchObject({ ok: false, brokenAt: 7, checked: 9 });
  });

  it("hides page views from user activity", async () => {
    await appendAudit(sql, { actorId: userId, action: "view.page", targetType: "page", targetId: "/x" });
    expect((await q.userActivity(userId, 50)).some((a) => a.action === "view.page")).toBe(false);
  });

  it("checks the database and migrations", async () => {
    const db = await q.dbHealth();
    expect(db.ok).toBe(true);
    expect(db.applied).toContain("001_init.sql");
  });

  it("versions the session setting and rejects stale writes", async () => {
    const cur = await q.getSessionSetting();
    await q.updateSessionSetting({ idleMinutes: 30, absoluteHours: 12 }, userId, cur.version);
    const next = await q.getSessionSetting();
    expect(next.version).toBe(cur.version + 1);
    await expect(q.updateSessionSetting({ idleMinutes: 20, absoluteHours: 12 }, userId, cur.version)).rejects.toThrow(/diubah/);
    const hist = await q.settingsHistory(50);
    expect(hist.some((h) => h.key === "session" && h.version === next.version)).toBe(true);
  });
});
