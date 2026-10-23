import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { requireEnv } from "../../scripts/env";
import type { Capability, Role } from "@/lib/auth/capabilities";

// Actions and queries use the app pool (DATABASE_URL): point it at bakom_test before importing them.
process.env.DATABASE_URL = requireEnv("TEST_DATABASE_URL");

const current: { user: { id: string; role: Role } | null } = { user: null };
vi.mock("@/lib/auth", async () => {
  const { can } = await import("@/lib/auth/capabilities");
  return {
    requireCapability: async (cap: Capability) => {
      if (!current.user || !can(current.user, cap)) throw new Error("NEXT_NOT_FOUND");
      return current.user;
    },
    getApiUser: async ({ capability }: { capability: Capability }) =>
      current.user && can(current.user, capability) ? current.user : null,
  };
});

const { publishDailyAction, rejectDailyAction, withdrawDailyAction } = await import("@/lib/reports/daily-actions");
const { serveDaily } = await import("@/lib/reports/daily-route");
const { listDailyReports, publishedOn } = await import("@/lib/queries/daily-reports");
const { sql } = await import("@/lib/db");

const tag = randomUUID().slice(0, 8);
const ids = {
  admin: "",
  viewer: "",
  analyst: "",
  daily: 0,
  media: 0,
  older: 0,
};
const PDF = Buffer.from("%PDF-1.4 uji laporan harian");
const as = (id: string, role: Role) => (current.user = { id, role });
const get = (path: string, site = "same-origin") =>
  new NextRequest(`http://localhost${path}`, {
    headers: { "sec-fetch-site": site },
  });

async function insert(kind: string, date: string, status: string): Promise<number> {
  const [r] = await sql<{ id: number }[]>`
    insert into generated_reports (kind, edition_date, status, filename, pdf, sha256, size_bytes, data, narrative_source, published_at)
    values (${kind}, ${date}, ${status}, ${`Uji_${kind}_${tag}.pdf`}, ${PDF}, ${"a".repeat(64)}, ${PDF.byteLength}, ${sql.json({})},
            'template', ${status === "published" ? new Date() : null})
    returning id`;
  return r.id;
}

beforeAll(async () => {
  await sql`delete from generated_reports where edition_date in ('2099-01-01', '2099-01-02')`;
  for (const role of ["admin", "viewer", "analyst"] as const) {
    const [u] = await sql<{ id: string }[]>`
      insert into users (email, name, role, password_hash) values (${`daily-${role}-${tag}@bakom.test`}, ${`Uji ${role}`}, ${role}, 'x')
      returning id`;
    ids[role] = u.id;
  }
  ids.older = await insert("daily", "2099-01-01", "published");
  ids.daily = await insert("daily", "2099-01-02", "draft");
  ids.media = await insert("media", "2099-01-02", "draft");
});

afterAll(async () => {
  await sql`delete from generated_reports where id = any(${[ids.older, ids.daily, ids.media]})`;
  await sql.end();
});

const audits = (id: number, action: string) =>
  sql<
    { actorId: string }[]
  >`select actor_id from audit_log where target_type = 'generated_report' and target_id = ${String(id)} and action = ${action}`;

describe("laporan harian (bakom_test)", () => {
  it("lists drafts for analysts but only published reports for viewers", async () => {
    const mine = (rows: { id: number }[]) => rows.map((r) => r.id).filter((id) => [ids.older, ids.daily, ids.media].includes(id));
    expect(mine(await listDailyReports({ role: "analyst" }, 1000)).sort()).toEqual([ids.older, ids.daily, ids.media].sort());
    expect(mine(await listDailyReports({ role: "viewer" }, 1000))).toEqual([ids.older]);
    expect((await publishedOn("2099-01-01")).daily?.id).toBe(ids.older);
    expect(await publishedOn("2099-01-02")).toEqual({}); // drafts never reach the Overview button
  });

  it("serves a viewer the latest published PDF with an audit entry, never a draft", async () => {
    as(ids.viewer, "viewer");
    const res = await serveDaily(get("/api/laporan/harian/pdf?jenis=daily"), "daily", null);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toBe(`attachment; filename="Uji_daily_${tag}.pdf"`);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(Buffer.from(await res.arrayBuffer()).equals(PDF)).toBe(true);
    expect((await audits(ids.older, "report.download")).map((a) => a.actorId)).toContain(ids.viewer);

    expect((await serveDaily(get("/x"), "daily", "2099-01-02")).status).toBe(404);
    expect((await serveDaily(get("/x"), "brief", "2099-01-02")).status).toBe(404);
    expect((await serveDaily(get("/x"), "daily", "2099-13-40")).status).toBe(404);
    expect((await serveDaily(get("/x", "cross-site"), "daily", "2099-01-01")).status).toBe(303);
  });

  it("lets an analyst download a draft but not publish it; an admin publishes once", async () => {
    as(ids.analyst, "analyst");
    expect((await serveDaily(get("/x"), "daily", "2099-01-02")).status).toBe(200);
    await expect(publishDailyAction(ids.daily)).rejects.toThrow("NEXT_NOT_FOUND");

    as(ids.admin, "admin");
    expect(await publishDailyAction(ids.daily)).toEqual({ ok: true });
    expect(await publishDailyAction(ids.daily)).toMatchObject({ ok: false });
    const [r] = await sql<{ status: string; publishedBy: string; publishedAt: Date | null }[]>`
      select status, published_by, published_at from generated_reports where id = ${ids.daily}`;
    expect(r).toMatchObject({ status: "published", publishedBy: ids.admin });
    expect(r.publishedAt).toBeInstanceOf(Date);
    expect(await audits(ids.daily, "report.publish")).toHaveLength(1);

    expect(await rejectDailyAction(ids.media)).toEqual({ ok: true });
    expect(await rejectDailyAction(ids.daily)).toMatchObject({ ok: false }); // published stays published
    as(ids.viewer, "viewer");
    expect((await serveDaily(get("/x"), "media", "2099-01-02")).status).toBe(404);
    expect((await serveDaily(get("/x"), "daily", null)).headers.get("content-disposition")).toContain(`Uji_daily_${tag}.pdf`);
  });

  it("lets an analyst Tarik a published report back to a draft, audited; a viewer cannot", async () => {
    as(ids.viewer, "viewer");
    await expect(withdrawDailyAction(ids.daily)).rejects.toThrow("NEXT_NOT_FOUND");
    as(ids.analyst, "analyst");
    expect(await withdrawDailyAction(ids.daily)).toEqual({ ok: true });
    expect(await withdrawDailyAction(ids.daily)).toMatchObject({ ok: false });
    const [r] = await sql<{ status: string; publishedAt: Date | null }[]>`
      select status, published_at from generated_reports where id = ${ids.daily}`;
    expect(r).toEqual({ status: "draft", publishedAt: null });
    expect((await audits(ids.daily, "report.withdraw")).map((a) => a.actorId)).toEqual([ids.analyst]);
    as(ids.viewer, "viewer");
    expect((await serveDaily(get("/x"), "daily", "2099-01-02")).status).toBe(404);
  });

  it("sends a signed-out request to login", async () => {
    current.user = null;
    const res = await serveDaily(get("/x"), "daily", null);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/login?next=%2Flaporan");
  });
});
