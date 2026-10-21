import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { requireEnv } from "../../scripts/env";

// Server actions use the app pool (DATABASE_URL): point it at bakom_test before importing them.
process.env.DATABASE_URL = requireEnv("TEST_DATABASE_URL");

const current = { user: { id: "", email: "", name: "", role: "user" as const, mfaEnabled: true, active: true } };
const fourEyes = { enabled: true };
vi.mock("@/lib/auth", () => ({ requireUser: async () => current.user, getSession: async () => null }));
vi.mock("@/lib/settings", () => ({ getSetting: async () => fourEyes }));

const { saveBriefAction, submitBriefAction, approveBriefAction, requestChangesAction } = await import("@/lib/reports/actions");
const { sql } = await import("@/lib/db");
const { listBriefs } = await import("@/lib/queries/reports");

const tag = randomUUID().slice(0, 8);
const ids = { a: "", b: "", c: "", brief: "", second: "" };
const sections = (body: string) => [{ key: "ringkasan", heading: "Ringkasan", body_md: body }];
const as = (id: string) => (current.user = { ...current.user, id, email: `${id}@bakom.test` });

beforeAll(async () => {
  for (const k of ["a", "b", "c"] as const) {
    const [u] = await sql<{ id: string }[]>`
      insert into users (email, name, role, password_hash) values (${`rpt-${k}-${tag}@bakom.test`}, ${`Uji ${k}`}, 'user', 'x')
      returning id`;
    ids[k] = u.id;
  }
  const [b] = await sql<{ id: string }[]>`
    insert into briefs (kind, title, created_by) values ('daily', ${`Uji laporan ${tag}`}, ${ids.a}) returning id`;
  ids.brief = b.id;
  await sql`insert into brief_versions (brief_id, version, content, author_id)
            values (${ids.brief}, 1, ${sql.json({ sections: sections("awal") })}, ${ids.a})`;
  const [s2] = await sql<{ id: string }[]>`
    insert into briefs (kind, title, created_by) values ('daily', ${`Uji laporan kedua ${tag}`}, ${ids.a}) returning id`;
  ids.second = s2.id;
  await sql`insert into brief_versions (brief_id, version, content, author_id)
            values (${ids.second}, 1, ${sql.json({ sections: sections("awal") })}, ${ids.a})`;
});

afterAll(async () => {
  await sql`delete from briefs where id = any(${[ids.brief, ids.second]})`;
  await sql.end();
});

const status = async () => (await sql<{ status: string; currentVersion: number; publishedVersion: number | null }[]>`
  select status, current_version, published_version from briefs where id = ${ids.brief}`)[0];

describe("brief workflow actions (bakom_test)", () => {
  it("saves a new version and rejects a stale base version", async () => {
    as(ids.a);
    expect(await saveBriefAction({ briefId: ids.brief, baseVersion: 1, sections: sections("diubah"), autosave: false })).toEqual({
      ok: true,
      version: 2,
      unchanged: false,
    });
    const stale = await saveBriefAction({ briefId: ids.brief, baseVersion: 1, sections: sections("lain"), autosave: true });
    expect(stale).toMatchObject({ ok: false, conflict: true });
    expect(await saveBriefAction({ briefId: ids.brief, baseVersion: 2, sections: sections("diubah"), autosave: true })).toMatchObject({
      ok: true,
      unchanged: true,
    });
    expect((await status()).currentVersion).toBe(2);
  });

  it("submits, locks editing, and enforces 4-eyes on approval", async () => {
    as(ids.a);
    expect(await submitBriefAction(ids.brief)).toMatchObject({ ok: true, version: 2 });
    expect(await saveBriefAction({ briefId: ids.brief, baseVersion: 2, sections: sections("x"), autosave: false })).toMatchObject({ ok: false });
    expect(await approveBriefAction(ids.brief, "")).toMatchObject({ ok: false, error: expect.stringMatching(/empat mata/) });
    expect((await status()).status).toBe("in_review");
  });

  it("another user approves and publishes; the brief is then locked", async () => {
    as(ids.b);
    expect(await approveBriefAction(ids.brief, "oke")).toMatchObject({ ok: true, version: 2 });
    expect(await status()).toEqual({ status: "published", currentVersion: 2, publishedVersion: 2 });
    expect(await saveBriefAction({ briefId: ids.brief, baseVersion: 2, sections: sections("x"), autosave: false })).toMatchObject({ ok: false });
    expect(await requestChangesAction(ids.brief, "ubah lagi")).toMatchObject({ ok: false });

    const chain = await sql<{ decision: string }[]>`select decision from brief_approvals where brief_id = ${ids.brief} order by id`;
    expect(chain.map((c) => c.decision)).toEqual(["submit", "approve", "publish"]);
    const audit = await sql<{ action: string }[]>`
      select action from audit_log where target_type = 'brief' and target_id = ${ids.brief} order by id`;
    expect(audit.map((a) => a.action)).toEqual(["brief.edit", "brief.submit", "brief.approve", "brief.publish"]);
  });

  it("hides a draft from users who never worked on it", async () => {
    as(ids.c);
    expect(await saveBriefAction({ briefId: ids.second, baseVersion: 1, sections: sections("x"), autosave: false })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/tidak ditemukan/),
    });
    const seen = async (role: "user" | "admin") => (await listBriefs("draft", { id: ids.c, role })).some((b) => b.id === ids.second);
    expect(await seen("user")).toBe(false);
    expect(await seen("admin")).toBe(true);
    expect((await listBriefs("draft", { id: ids.a, role: "user" })).some((b) => b.id === ids.second)).toBe(true);
  });

  it("4-eyes keeps every author and the submitter from approving", async () => {
    as(ids.a);
    expect(await submitBriefAction(ids.second)).toMatchObject({ ok: true });
    as(ids.b); // in review: every user may review it
    expect(await requestChangesAction(ids.second, "tambah data")).toMatchObject({ ok: true });
    expect(await saveBriefAction({ briefId: ids.second, baseVersion: 1, sections: sections("salah ketik"), autosave: false })).toMatchObject({
      ok: true,
      version: 2,
    });
    as(ids.a);
    expect(await submitBriefAction(ids.second)).toMatchObject({ ok: true, version: 2 });
    expect(await approveBriefAction(ids.second, "")).toMatchObject({ ok: false, error: expect.stringMatching(/empat mata/) });
    as(ids.b); // wrote only the last version, still an author
    expect(await approveBriefAction(ids.second, "")).toMatchObject({ ok: false, error: expect.stringMatching(/empat mata/) });
    as(ids.c);
    expect(await approveBriefAction(ids.second, "oke")).toMatchObject({ ok: true, version: 2 });
  });
});
