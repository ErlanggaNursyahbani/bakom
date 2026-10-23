import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { requireEnv } from "../../scripts/env";
import type { Capability, Role } from "@/lib/auth/capabilities";

// Server actions use the app pool (DATABASE_URL): point it at bakom_test before importing them.
process.env.DATABASE_URL = requireEnv("TEST_DATABASE_URL");

const current = { user: { id: "", email: "", name: "", role: "admin" as Role, mfaEnabled: true, active: true } };
const fourEyes = { enabled: true };
vi.mock("@/lib/auth", async () => {
  const { can } = await import("@/lib/auth/capabilities");
  return {
    requireUser: async () => current.user,
    requireCapability: async (cap: Capability) => {
      if (!can(current.user, cap)) throw new Error("NEXT_NOT_FOUND");
      return current.user;
    },
    getSession: async () => null,
  };
});
vi.mock("@/lib/settings", () => ({ getSetting: async () => fourEyes }));

const { saveBriefAction, submitBriefAction, approveBriefAction, requestChangesAction, createPeriodDraftAction } = await import(
  "@/lib/reports/actions"
);
const { sql } = await import("@/lib/db");
const { listBriefs } = await import("@/lib/queries/reports");

const tag = randomUUID().slice(0, 8);
const ids = { a: "", b: "", c: "", brief: "", second: "" };
const sections = (body: string) => [{ key: "ringkasan", heading: "Ringkasan", body_md: body }];
const as = (id: string, role: Role = "admin") => (current.user = { ...current.user, id, role, email: `${id}@bakom.test` });

beforeAll(async () => {
  for (const k of ["a", "b", "c"] as const) {
    const [u] = await sql<{ id: string }[]>`
      insert into users (email, name, role, password_hash) values (${`rpt-${k}-${tag}@bakom.test`}, ${`Uji ${k}`}, 'admin', 'x')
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
    as(ids.c, "operator");
    expect(await saveBriefAction({ briefId: ids.second, baseVersion: 1, sections: sections("x"), autosave: false })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/tidak ditemukan/),
    });
    const seen = async (role: Role) => (await listBriefs("draft", { id: ids.c, role })).some((b) => b.id === ids.second);
    expect(await seen("operator")).toBe(false);
    expect(await seen("viewer")).toBe(false);
    expect(await seen("analyst")).toBe(true);
    expect(await seen("admin")).toBe(true);
    expect((await listBriefs("draft", { id: ids.a, role: "operator" })).some((b) => b.id === ids.second)).toBe(true);
  });

  it("4-eyes keeps every author and the submitter from approving", async () => {
    as(ids.a);
    expect(await submitBriefAction(ids.second)).toMatchObject({ ok: true });
    as(ids.b); // in review: any Admin/Super Admin may review it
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

/* Period report: fixtures on 2004-05-0x (no other suite uses them). P1 curated, P3 pipeline, no edition on P2. */
const [P1, P2, P3] = ["2004-05-01", "2004-05-02", "2004-05-03"];
const ISSUE = `zz-rp-${tag}`;

/** Run a redirecting form action and return where it redirected. */
async function redirectOf(action: (f: FormData) => Promise<void>, fields: Record<string, string>): Promise<string> {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  try {
    await action(f);
  } catch (err) {
    const digest = String((err as { digest?: string }).digest ?? "");
    if (digest.startsWith("NEXT_REDIRECT")) return digest.split(";")[2];
    throw err;
  }
  throw new Error("action did not redirect");
}

describe("createPeriodDraftAction (bakom_test)", () => {
  const created: string[] = [];

  beforeAll(async () => {
    await sql`insert into issues (key, name, kind) values (${ISSUE}, 'Isu Periode Uji', 'issue')`;
    await sql`insert into editions (date, headline) values (${P1}, 'Kurasi uji')`;
    await sql`insert into editions (date, provenance) values (${P3}, ${sql.json({ pipeline: "test" })})`;
    await sql`insert into issue_snapshots (edition_date, issue_key, vm, tier) values (${P1}, ${ISSUE}, 50, 'grey'), (${P3}, ${ISSUE}, 74, 'red')`;
    await sql`insert into recommendations (edition_date, priority, action, actors, product, kind, sort_order)
              values (${P1}, 'P1', 'Arahan uji periode', ${["Bakom"]}, 'daily', 'arahan_ringkas', 1)`;
  });

  afterAll(async () => {
    await sql`delete from briefs where id = any(${created})`;
    await sql`delete from recommendations where edition_date = ${P1}`;
    await sql`delete from issue_snapshots where issue_key = ${ISSUE}`;
    await sql`delete from editions where date in (${P1}, ${P3})`;
    await sql`delete from issues where key = ${ISSUE}`;
  });

  it("creates an audited period draft with its span, coverage and template sections", async () => {
    as(ids.a);
    const to = await redirectOf(createPeriodDraftAction, { from: P1, to: P3 });
    const id = to.replace("/laporan/", "");
    created.push(id);
    const [b] = await sql<{ kind: string; title: string; editionDate: string; status: string; provenance: unknown }[]>`
      select kind, title, edition_date, status, provenance from briefs where id = ${id}`;
    expect(b).toMatchObject({ kind: "period", title: "Laporan 3 hari · 1–3 Mei 2004", editionDate: P3, status: "draft" });
    expect(b.provenance).toMatchObject({ period: { from: P1, to: P3 }, coverage: { available: 2, total: 3 } });
    const [v] = await sql<{ content: { sections: { key: string; body_md: string }[] } }[]>`
      select content from brief_versions where brief_id = ${id} and version = 1`;
    const body = Object.fromEntries(v.content.sections.map((s) => [s.key, s.body_md]));
    expect(Object.keys(body)).toHaveLength(8);
    expect(body["isu-naik"]).toContain("+24,0");
    expect(body.arahan).toContain("Arahan uji periode");
    expect(body.cakupan).toContain("Hari tanpa edisi: 2 Mei.");
    const [audit] = await sql<{ action: string; meta: { kind: string; coverage: unknown } }[]>`
      select action, meta from audit_log where target_type = 'brief' and target_id = ${id}`;
    expect(audit).toMatchObject({ action: "brief.create", meta: { kind: "period", coverage: { available: 2, total: 3 } } });

    // The same period again gets a numbered title instead of failing the unique constraint.
    const again = (await redirectOf(createPeriodDraftAction, { from: P1, to: P3 })).replace("/laporan/", "");
    created.push(again);
    expect((await sql<{ title: string }[]>`select title from briefs where id = ${again}`)[0].title).toBe("Laporan 3 hari · 1–3 Mei 2004 (2)");
  });

  it("refuses a period without editions and a single day", async () => {
    as(ids.a);
    expect(await redirectOf(createPeriodDraftAction, { from: P2, to: P2 })).toBe("/laporan?galat=periode-kosong");
    expect(await redirectOf(createPeriodDraftAction, { d: P1 })).toBe("/laporan?galat=periode");
    expect(await redirectOf(createPeriodDraftAction, { from: "x", to: P3 })).toBe("/laporan?galat=periode");
  });
});
