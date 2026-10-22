import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { requireEnv } from "../../scripts/env";
import { createSql } from "@/lib/db-core";
import { latestEditionWith } from "@/lib/queries/editions";
import { getIssueDetail, listVmHistory } from "@/lib/queries/issues";
import { getIssueDrivers, getOutletVolume, listLiveByIssue, listLiveIssueArticles, rankOfficialMentions } from "@/lib/queries/live";
import { getOverview } from "@/lib/queries/overview";

/**
 * Section fallback + live layer. Fixtures live on 2003-03-0x dates and `zz-fl-` keys so they never collide with
 * other suites: D1 is a curated edition, D2 a pipeline edition with only issue snapshots.
 */
const sql = createSql(requireEnv("TEST_DATABASE_URL"), { max: 2 });
const D1 = "2003-03-01";
const D2 = "2003-03-02";
const A = "zz-fl-alpha";
const OFF = "zz-fl-pejabat";
const SRC = "pipeline:test-fl";
/** D2's news day: 07.00 WIB on D1 → 07.00 WIB on D2. */
const WIN = { from: new Date(`${D1}T07:00:00+07:00`), to: new Date(`${D2}T07:00:00+07:00`) };

async function insert(table: string, rows: Record<string, unknown>[]) {
  for (const r of rows) await sql`insert into ${sql(table)} ${sql(r as Record<string, string>)}`;
}

async function cleanup() {
  await sql`delete from articles where source = ${SRC} or raw_id = 'zz-fl-seed'`;
  await sql`delete from briefs where edition_date in (${D1}, ${D2})`;
  await sql`delete from editions where date in (${D1}, ${D2})`;
  await sql`delete from officials where slug = ${OFF}`;
  await sql`delete from issues where key = ${A}`;
}

const article = (n: number, at: string, extra: Record<string, unknown> = {}) => ({
  title: `Berita ${n}`,
  url: `https://example.test/zz-fl/${n}`,
  outlet: "Zzfl Media",
  publishedAt: new Date(at),
  source: SRC,
  rawId: `zz-fl-${n}`,
  ...extra,
});

beforeAll(async () => {
  await cleanup();
  await insert("issues", [{ key: A, name: "Alpha Fallback", shortName: "Alpha", kind: "issue" }]);
  await insert("officials", [{ slug: OFF, name: "Kombes Pol Zulfa Ramadhani" }]);
  await insert("editions", [
    { date: D1, headline: "Kurasi", summary: "Ringkasan kurasi", findings: sql.json([{ title: "T", body: "Temuan" }]) },
    { date: D2 },
  ]);
  await insert("issue_snapshots", [
    { editionDate: D1, issueKey: A, vm: 70, tier: "gold", level: "siaga", kontraPct: 55 },
    { editionDate: D2, issueKey: A, vm: 75, tier: "red" },
  ]);
  await insert("recommendations", [
    { editionDate: D1, issueKey: A, priority: "P1", action: "Arahan kurasi", product: "daily", kind: "arahan_ringkas", sortOrder: 1 },
  ]);
  await insert("briefs", [{ editionDate: D1, kind: "statement_map", title: "zz-fl peta", topicKey: A }]);
  await insert("statements", [{ editionDate: D1, no: 1, summary: "Pernyataan", alignment: "sejalan", speakerName: "Menteri" }]);
  await insert("articles", [
    article(1, `${D1}T08:00:00+07:00`, { issueKey: A, title: "Zulfa Ramadhani bicara soal Alpha" }),
    article(2, `${D1}T12:00:00+07:00`, { issueKey: A, snippet: "kata kombes pol zulfa ramadhani" }),
    article(3, `${D2}T06:00:00+07:00`, { issueKey: A, outlet: "Zzfl Lain" }),
    article(4, `${D1}T09:00:00+07:00`, { title: "Tanpa isu" }),
    article(5, `${D2}T08:00:00+07:00`, { issueKey: A, title: "Setelah jendela: Zulfa Ramadhani" }),
    article(6, `${D1}T10:00:00+07:00`, { issueKey: A, source: "seed", rawId: "zz-fl-seed", title: "Kurasi Zulfa Ramadhani" }),
  ]);
});

afterAll(async () => {
  await cleanup();
  await sql.end();
});

describe("latestEditionWith", () => {
  it("falls back to the latest earlier edition that has the section", async () => {
    expect(await latestEditionWith("statements", D2, sql)).toBe(D1);
    expect(await latestEditionWith("statements", D1, sql)).toBe(D1);
    expect(await latestEditionWith("arahan", D2, sql)).toBe(D1);
    expect(await latestEditionWith("findings", D2, sql)).toBe(D1);
    expect(await latestEditionWith("recommendations", D2, sql)).toBe(D1);
  });

  it("returns null when no edition on or before the date has it", async () => {
    expect(await latestEditionWith("statements", "2000-01-01", sql)).toBeNull();
  });
});

describe("pages on a pipeline-only edition", () => {
  it("Hari Ini takes Arahan P1 and findings from the curated edition", async () => {
    const ov = await getOverview(D2, sql);
    expect(ov!.arahanDate).toBe(D1);
    expect(ov!.arahan.map((a) => a.action)).toEqual(["Arahan kurasi"]);
    expect(ov!.notes).toMatchObject({ date: D1, summary: "Ringkasan kurasi", findings: [{ title: "T", body: "Temuan" }] });
    expect(ov!.issues[0]).toMatchObject({ key: A, vm: 75, level: null, kontraPct: null });
  });

  it("issue detail keeps the selected snapshot but shows curated sections with their edition", async () => {
    const d = await getIssueDetail(D2, A, sql);
    expect(d!.snapshot?.vm).toBe(75);
    expect(d!.curated).toMatchObject({ recommendations: D1, statements: D1 });
    expect(d!.recommendations.map((r) => r.action)).toEqual(["Arahan kurasi"]);
    expect(d!.statements.map((s) => s.summary)).toEqual(["Pernyataan"]);
  });
});

describe("live layer", () => {
  it("groups the window's pipeline articles per issue, newest first", async () => {
    const groups = await listLiveByIssue(WIN, 2, sql);
    const g = groups.find((x) => x.key === A);
    expect(g).toMatchObject({ label: "Alpha", total: 3 });
    expect(g!.articles.map((a) => a.title)).toEqual(["Berita 3", "Berita 2"]);
  });

  it("lists one issue's articles with the total", async () => {
    const r = await listLiveIssueArticles(A, WIN, 1, sql);
    expect(r.total).toBe(3);
    expect(r.articles.map((a) => a.title)).toEqual(["Berita 3"]);
  });

  it("counts volume per outlet (pipeline only, window only)", async () => {
    const v = await getOutletVolume(WIN, 10, sql);
    expect(v.outlets.filter((o) => o.outlet.startsWith("Zzfl"))).toEqual([
      { outlet: "Zzfl Media", articles: 3 },
      { outlet: "Zzfl Lain", articles: 1 },
    ]);
    expect(v.total).toBeGreaterThanOrEqual(4);
    expect(v.tagged).toBeGreaterThanOrEqual(3);
  });

  it("ranks officials by articles naming them in title or snippet, rank prefix optional", async () => {
    const r = await rankOfficialMentions(WIN, 50, sql);
    expect(r.officials.find((o) => o.slug === OFF)?.mentions).toBe(2);
  });

  it("explains an issue's coverage: unique articles vs the window before, top outlets, headlines", async () => {
    const d = await getIssueDrivers(A, WIN, sql);
    expect(d).toMatchObject({ articles: 3, prevArticles: 0, outlets: 2 });
    expect(d.topOutlets).toEqual([
      { outlet: "Zzfl Media", articles: 2 },
      { outlet: "Zzfl Lain", articles: 1 },
    ]);
    expect(d.headlines.map((h) => h.title)).toEqual(["Berita 3", "Berita 2", "Zulfa Ramadhani bicara soal Alpha"]);
  });

  it("lists each issue's VM over the last editions, oldest first", async () => {
    const h = await listVmHistory(D2, 2, sql);
    expect(h.get(A)).toEqual([70, 75]);
  });
});
