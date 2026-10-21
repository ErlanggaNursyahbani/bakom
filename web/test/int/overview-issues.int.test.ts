import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { requireEnv } from "../../scripts/env";
import { createSql } from "@/lib/db-core";
import { getIssueDetail, listIssueSnapshots } from "@/lib/queries/issues";
import { SCORE_NARASI_SERIES, getOverview } from "@/lib/queries/overview";

/** Fixtures live on 2001-01-0x dates and `zz-oi-` keys so they never collide with other suites. */
const sql = createSql(requireEnv("TEST_DATABASE_URL"), { max: 2 });
const D1 = "2001-01-01";
const D2 = "2001-01-02";
const A = "zz-oi-alpha";
const B = "zz-oi-beta";

/** Insert rows one by one so each row may omit columns (their defaults apply). */
async function insert(table: string, rows: Record<string, unknown>[]) {
  for (const r of rows) await sql`insert into ${sql(table)} ${sql(r as Record<string, string>)}`;
}

async function cleanup() {
  await sql`delete from briefs where edition_date in (${D1}, ${D2})`;
  await sql`delete from articles where issue_key in (${A}, ${B})`;
  await sql`delete from series where series_key = ${SCORE_NARASI_SERIES} and ts < '2001-02-01'`;
  await sql`delete from editions where date in (${D1}, ${D2})`;
  await sql`delete from issues where key in (${A}, ${B})`;
}

beforeAll(async () => {
  await cleanup();
  await insert("issues", [
    { key: A, name: "Alpha Issue", shortName: "Alpha", kind: "issue" },
    { key: B, name: "Beta Program", kind: "program" },
  ]);
  await insert("editions", [
    { date: D1, headline: "Kemarin" },
    {
      date: D2,
      headline: "Alpha naik ke Siaga.",
      statusLevel: "siaga",
      asOf: new Date("2001-01-02T00:30:00Z"),
      findings: sql.json([{ title: "Perubahan", body: "Alpha naik." }, { nope: 1 }]),
    },
  ]);
  await insert("issue_snapshots", [
    { editionDate: D1, issueKey: A, vm: 60, tier: "gold", level: "waspada", rank: 1 },
    { editionDate: D1, issueKey: B, vm: 70, tier: "gold", level: "siaga", rank: 2 },
    {
      editionDate: D2,
      issueKey: A,
      vm: 80.5,
      tier: "red",
      level: "siaga",
      kontraPct: 64,
      trigger: "Pemicu alpha",
      rank: 1,
      analysis: sql.json(["Analisis 1", "", 5]),
      dos: sql.json(["Lakukan"]),
      provenance: sql.json({ pdf: "Daily_Brief.pdf", page: 5 }),
    },
    { editionDate: D2, issueKey: B, vm: 50, tier: "grey", rank: 2 },
  ]);
  await insert("recommendations", [
    { editionDate: D2, issueKey: A, priority: "P1", action: "Arahan alpha", actors: ["Bakom"], product: "daily", kind: "arahan_ringkas", sortOrder: 1 },
    { editionDate: D2, issueKey: B, priority: "P2", action: "Bukan P1", product: "daily", kind: "arahan_isu", sortOrder: 2 },
    { editionDate: D2, issueKey: A, priority: "P1", action: "Arahan MS", product: "media_summary", kind: "arahan_ringkas", sortOrder: 1 },
  ]);
  await insert("series", [
    { seriesKey: SCORE_NARASI_SERIES, ts: new Date("2001-01-01T00:00:00+07:00"), value: 16 },
    { seriesKey: SCORE_NARASI_SERIES, ts: new Date("2001-01-02T00:00:00+07:00"), value: 11 },
    { seriesKey: SCORE_NARASI_SERIES, ts: new Date("2001-01-03T00:00:00+07:00"), value: 99 },
  ]);
  await insert("articles", [
    { title: "Dalam jendela", issueKey: A, isKey: true, publishedAt: new Date("2001-01-02T06:00:00+07:00"), source: "manual", rawId: "zz-oi-1" },
    { title: "Setelah edisi", issueKey: A, isKey: true, publishedAt: new Date("2001-01-03T01:00:00+07:00"), source: "manual", rawId: "zz-oi-2" },
    { title: "Bukan kunci", issueKey: A, isKey: false, publishedAt: new Date("2001-01-02T06:00:00+07:00"), source: "manual", rawId: "zz-oi-3" },
  ]);
  await insert("briefs", [{ editionDate: D2, kind: "statement_map", title: "zz-oi peta", topicKey: A }]);
  await insert("statements", [
    { editionDate: D2, no: 1, summary: "Netral", alignment: "netral", speakerName: "Juru Bicara" },
    { editionDate: D2, no: 2, summary: "Pemicu", alignment: "sejalan", isTrigger: true, speakerName: "Menteri" },
    { editionDate: D2, no: 3, summary: "Menekan", alignment: "menekan", speakerName: "Ketua" },
  ]);
});

afterAll(async () => {
  await cleanup();
  await sql.end();
});

describe("listIssueSnapshots", () => {
  it("returns rank order with Δ from the previous edition", async () => {
    const rows = await listIssueSnapshots(D2, sql);
    expect(rows.map((r) => r.key)).toEqual([A, B]);
    expect(rows[0]).toMatchObject({ label: "Alpha", vm: 80.5, vmBefore: 60, delta: 20.5, level: "siaga", kontraPct: 64 });
    expect(rows[1]).toMatchObject({ label: "Beta Program", vmBefore: 70, delta: -20, level: null });
  });

  it("has no Δ on the first edition", async () => {
    const rows = await listIssueSnapshots(D1, sql);
    expect(rows.every((r) => r.delta === null)).toBe(true);
  });
});

describe("getOverview", () => {
  it("assembles edition, Score Narasi (no future points), Arahan P1 and previous Siaga count", async () => {
    const ov = await getOverview(D2, sql);
    expect(ov).not.toBeNull();
    expect(ov!.edition).toMatchObject({ headline: "Alpha naik ke Siaga.", statusLevel: "siaga" });
    expect(ov!.edition.findings).toEqual([{ title: "Perubahan", body: "Alpha naik." }]);
    expect(ov!.scoreNarasi).toEqual({ value: 11, delta: -5, day: D2, stale: false });
    expect(ov!.arahan.map((a) => a.action)).toEqual(["Arahan alpha"]);
    expect(ov!.arahan[0]).toMatchObject({ issueKey: A, issueLabel: "Alpha", actors: ["Bakom"] });
    expect(ov!.prevAttentionCount).toBe(1);
    expect(ov!.dailyBriefId).toBeNull();
  });

  it("returns null for a missing edition and no previous count on the first edition", async () => {
    expect(await getOverview("2001-01-09", sql)).toBeNull();
    expect((await getOverview(D1, sql))!.prevAttentionCount).toBeNull();
  });
});

describe("getIssueDetail", () => {
  it("returns snapshot, texts, history, recs, windowed key articles and statements", async () => {
    const d = await getIssueDetail(D2, A, sql);
    expect(d).not.toBeNull();
    expect(d!.snapshot?.delta).toBe(20.5);
    expect(d!.analysis).toEqual(["Analisis 1"]);
    expect(d!.dos).toEqual(["Lakukan"]);
    expect(d!.donts).toEqual([]);
    expect(d!.history).toEqual([
      { date: D1, vm: 60, level: "waspada" },
      { date: D2, vm: 80.5, level: "siaga" },
    ]);
    expect(d!.recommendations.map((r) => r.action)).toEqual(["Arahan alpha", "Arahan MS"]);
    expect(d!.articles.map((a) => a.title)).toEqual(["Dalam jendela"]);
    expect(d!.statements.map((s) => s.no)).toEqual([2, 3, 1]);
    expect(d!.statementCounts).toEqual({ sejalan: 1, perlu_diselaraskan: 0, menekan: 1, netral: 1 });
  });

  it("returns null for an unknown key and a null snapshot when the issue is absent from the edition", async () => {
    expect(await getIssueDetail(D2, "zz-oi-none", sql)).toBeNull();
    await sql`delete from issue_snapshots where edition_date = ${D1} and issue_key = ${B}`;
    const d = await getIssueDetail(D1, B, sql);
    expect(d!.snapshot).toBeNull();
    expect(d!.statements).toEqual([]);
  });
});
