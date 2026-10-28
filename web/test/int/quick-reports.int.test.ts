import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { requireEnv } from "../../scripts/env";
import type { Capability, Role } from "@/lib/auth/capabilities";

// Server actions use the app pool (DATABASE_URL): point it at bakom_test before importing them.
process.env.DATABASE_URL = requireEnv("TEST_DATABASE_URL");

const current = { user: { id: "", email: "", name: "", role: "operator" as Role, mfaEnabled: true, active: true } };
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

const { createQuickDraftAction, createTopicDraftAction } = await import("@/lib/reports/actions");
const { sql } = await import("@/lib/db");
const { PERSONS } = await import("@/components/presiden/model");

/*
 * Fixtures on 2003-06-xx (no other suite uses them): D1 and D2 editions, one issue, one article. D10 keeps D2 from
 * being the latest edition (the latest one's news window runs to now), as on a database with real editions.
 */
const tag = randomUUID().slice(0, 8);
const [D1, D2, D10] = ["2003-06-01", "2003-06-02", "2003-06-10"];
const ISSUE = `zz-qr-${tag}`;
const WORD = `gempaqr${tag}`;
const KEYWORD = `zebraqr${tag}`;
const created: string[] = [];
let userId = "";
// The President & VP Watch needs both people in officials (seeded reference data); add them on an unseeded DB.
const PEOPLE = [
  { slug: PERSONS.presiden.slug, name: "Prabowo Subianto" },
  { slug: PERSONS.wapres.slug, name: "Gibran Rakabuming Raka" },
];
let addedPeople: string[] = [];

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

const draftOf = async (to: string) => {
  expect(to).toMatch(/^\/laporan\/[0-9a-f-]{36}$/);
  const id = to.replace("/laporan/", "");
  created.push(id);
  const [b] = await sql<{ kind: string; title: string; editionDate: string; status: string; provenance: Record<string, unknown> }[]>`
    select kind, title, edition_date, status, provenance from briefs where id = ${id}`;
  const [v] = await sql<{ content: { sections: { key: string; heading: string; body_md: string }[] } }[]>`
    select content from brief_versions where brief_id = ${id} and version = 1`;
  const [audit] = await sql<{ action: string; actorId: string; meta: Record<string, unknown> }[]>`
    select action, actor_id, meta from audit_log where target_type = 'brief' and target_id = ${id}`;
  return { ...b, sections: v.content.sections, audit };
};

beforeAll(async () => {
  const [u] = await sql<{ id: string }[]>`
    insert into users (email, name, role, password_hash) values (${`qr-${tag}@bakom.test`}, 'Uji operator', 'operator', 'x') returning id`;
  userId = u.id;
  current.user = { ...current.user, id: userId, email: `qr-${tag}@bakom.test`, role: "operator" };
  await sql`insert into editions (date, as_of, provenance) values (${D1}, ${`${D1}T07:00:00+07:00`}, ${sql.json({ pdf: "uji" })}),
                                                             (${D2}, ${`${D2}T07:00:00+07:00`}, ${sql.json({ pdf: "uji" })}),
                                                             (${D10}, ${`${D10}T07:00:00+07:00`}, ${sql.json({ pdf: "uji" })})`;
  addedPeople = (await sql<{ slug: string }[]>`insert into officials ${sql(PEOPLE)} on conflict (slug) do nothing returning slug`).map((r) => r.slug);
  await sql`insert into issues (key, name, short_name) values (${ISSUE}, ${`Uji ${WORD}`}, ${`Uji ${WORD}`})`;
  await sql`insert into issue_snapshots (edition_date, issue_key, vm, tier, level, kontra_pct, trigger, rank)
            values (${D1}, ${ISSUE}, 70, 'gold', 'siaga', 55, 'Pemicu uji lama', 1),
                   (${D2}, ${ISSUE}, 74.5, 'red', 'siaga', 62, 'Pemicu uji', 1)`;
  await sql`insert into recommendations (edition_date, issue_key, priority, timing, action, actors, product, kind)
            values (${D2}, ${ISSUE}, 'P1', 'Pagi', 'Aksi uji quick report', ${["Bakom"]}, 'daily', 'arahan_ringkas')`;
  // Inside D2's window (D1 07.00 → D2 07.00 WIB).
  await sql`insert into articles (url, title, outlet, published_at, issue_key, sentiment, source, raw_id)
            values (${`https://uji.test/${tag}/1`}, ${`Berita ${WORD} dan ${KEYWORD}`}, 'Media Uji', ${`${D2}T03:00:00+07:00`}, ${ISSUE}, 'negatif', 'pipeline:uji', ${`qr-${tag}-1`})`;
});

afterAll(async () => {
  if (created.length) await sql`delete from briefs where id = any(${created})`;
  await sql`delete from articles where raw_id like ${`qr-${tag}-%`}`;
  await sql`delete from recommendations where issue_key = ${ISSUE}`;
  await sql`delete from issue_snapshots where issue_key = ${ISSUE}`;
  await sql`delete from issues where key = ${ISSUE}`;
  await sql`delete from editions where date in (${D1}, ${D2}, ${D10})`;
  if (addedPeople.length) await sql`delete from officials where slug = any(${addedPeople})`;
  await sql`update users set active = false where id = ${userId}`;
  await sql.end();
});

describe("Generate cepat (createQuickDraftAction)", () => {
  it("drafts an audited Flash Report for one issue from the edition's data", async () => {
    const b = await draftOf(await redirectOf(createQuickDraftAction, { jenis: "flash", d: D2, isu: ISSUE }));
    expect(b).toMatchObject({ kind: "topic", editionDate: D2, status: "draft", provenance: { report: "flash", issue: ISSUE, edition: D2 } });
    expect(b.title).toBe(`Flash Report — Uji ${WORD} · 2 Jun 2003`);
    const body = Object.fromEntries(b.sections.map((s) => [s.key, s.body_md]));
    expect(body.ringkasan).toContain("Viral Meter 74,5");
    expect(body.ringkasan).toContain("+4,5 dari edisi sebelumnya");
    expect(body["viral-meter"]).toContain("| 1 Jun 2003 | 70,0 | Siaga |");
    expect(body.rekomendasi).toContain("Aksi uji quick report");
    expect(body.sentimen).toContain("1 negatif");
    expect(b.audit).toMatchObject({ action: "brief.create", actorId: userId, meta: { report: "flash", kind: "topic" } });
  });

  it("asks for an issue, refuses an unknown edition, and reports an empty one", async () => {
    expect(await redirectOf(createQuickDraftAction, { jenis: "flash", d: D2 })).toBe("/laporan?galat=isu&cepat=flash");
    expect(await redirectOf(createQuickDraftAction, { jenis: "flash", d: "2003-06-03", isu: ISSUE })).toBe("/laporan?galat=edisi");
    expect(await redirectOf(createQuickDraftAction, { jenis: "nope", d: D2 })).toBe("/laporan?galat=input");
    expect(await redirectOf(createQuickDraftAction, { jenis: "flash", d: D1, isu: "zz-tidak-ada" })).toBe("/laporan?galat=kosong&cepat=flash");
  });

  it("drafts the President & VP Watch side by side", async () => {
    const b = await draftOf(await redirectOf(createQuickDraftAction, { jenis: "presiden", d: D2 }));
    expect(b).toMatchObject({ kind: "topic", provenance: { report: "presiden" } });
    const metrik = b.sections.find((s) => s.key === "metrik")!.body_md;
    expect(metrik).toContain("| Sebutan berita |");
    expect(b.sections.map((s) => s.key)).toContain("belum-terhubung");
  });

  it("is refused to a Viewer", async () => {
    current.user = { ...current.user, role: "viewer" };
    await expect(createQuickDraftAction(new FormData())).rejects.toThrow(/NEXT_NOT_FOUND/);
    await expect(createTopicDraftAction(new FormData())).rejects.toThrow(/NEXT_NOT_FOUND/);
    current.user = { ...current.user, role: "operator" };
  });
});

describe("Report Topik Custom (createTopicDraftAction)", () => {
  it("reads type, issue and date from the request", async () => {
    const b = await draftOf(await redirectOf(createTopicDraftAction, { topik: `sentimen ${WORD} 2 jun`, d: D2 }));
    expect(b).toMatchObject({ kind: "topic", editionDate: D2, provenance: { report: "topik", type: "sentimen", issue: ISSUE } });
    expect(b.title).toBe(`Analisis sentimen — Uji ${WORD} · 2 Jun 2003`);
    expect(b.sections[1].key).toBe("sentimen");
  });

  it("falls back to a keyword report over stored articles", async () => {
    const b = await draftOf(await redirectOf(createTopicDraftAction, { topik: `analisis ${KEYWORD}`, d: D2 }));
    expect(b).toMatchObject({ provenance: { report: "topik", terms: [KEYWORD] } });
    expect(b.sections[0].body_md).toContain("muncul di 1 judul");
  });

  it("returns to the form with clarify chips when nothing matches", async () => {
    const to = await redirectOf(createTopicDraftAction, { topik: `laporan qqqq${tag}`, d: D2 });
    expect(to).toBe(`/laporan?topik=laporan+qqqq${tag}&klarifikasi=1&d=${D2}#topik`);
    expect(await redirectOf(createTopicDraftAction, { topik: "ab", d: D2 })).toBe("/laporan?galat=topik#topik");
  });
});
