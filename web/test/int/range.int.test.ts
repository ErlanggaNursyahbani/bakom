import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { requireEnv } from "../../scripts/env";
import { createSql } from "@/lib/db-core";
import { articleStats, editionsIn, issueSeries, resolvePageRange, statementsIn } from "@/lib/queries/range";

/**
 * Date-range aggregates. Fixtures live on 2003-04-xx dates and `zz-rg-` keys so they never collide with other
 * suites: D1 curated, D2 + D4 pipeline, no edition on D3 (a gap), D10 keeps D4 from being the latest.
 */
const sql = createSql(requireEnv("TEST_DATABASE_URL"), { max: 2 });
const [D1, D2, D3, D4, D10] = ["2003-04-01", "2003-04-02", "2003-04-03", "2003-04-04", "2003-04-10"];
const A = "zz-rg-alpha";
const B = "zz-rg-beta";
const OFF = "zz-rg-pejabat";
const SRC = "pipeline:test-rg";
const PIPE = { pipeline: "test" };
const SPAN = { from: D1, to: D4 };
/** D1's news day starts 07.00 WIB on 31 Mar; D4's ends 07.00 WIB on D4. */
const WIN = { from: new Date("2003-03-31T07:00:00+07:00"), to: new Date(`${D4}T07:00:00+07:00`) };

async function insert(table: string, rows: Record<string, unknown>[]) {
  for (const r of rows) await sql`insert into ${sql(table)} ${sql(r as Record<string, string>)}`;
}

async function cleanup() {
  await sql`delete from articles where source = ${SRC}`;
  await sql`delete from editions where date in (${D1}, ${D2}, ${D4}, ${D10})`;
  await sql`delete from officials where slug = ${OFF}`;
  await sql`delete from issues where key in (${A}, ${B})`;
}

const article = (n: number, at: string, issueKey: string | null = A) => ({
  title: `Berita rg ${n}`,
  url: `https://example.test/zz-rg/${n}`,
  outlet: n % 2 ? "Zzrg Satu" : "Zzrg Dua",
  publishedAt: new Date(at),
  source: SRC,
  rawId: `zz-rg-${n}`,
  issueKey,
});

beforeAll(async () => {
  await cleanup();
  await insert("issues", [
    { key: A, name: "Alpha Rentang", shortName: "Alpha", kind: "issue" },
    { key: B, name: "Beta Rentang", kind: "issue" },
  ]);
  await insert("officials", [{ slug: OFF, name: "Zara Rentangwati" }]);
  await insert("editions", [
    { date: D1, headline: "Kurasi" },
    { date: D2, provenance: sql.json(PIPE) },
    { date: D4, provenance: sql.json(PIPE) },
    { date: D10, provenance: sql.json(PIPE) },
  ]);
  await insert("issue_snapshots", [
    { editionDate: D1, issueKey: A, vm: 60, tier: "gold", level: "waspada" },
    { editionDate: D2, issueKey: A, vm: 80, tier: "red", level: "siaga" },
    { editionDate: D4, issueKey: A, vm: 75, tier: "red", level: "siaga" },
    { editionDate: D1, issueKey: B, vm: 40, tier: "grey" },
    { editionDate: D10, issueKey: B, vm: 99, tier: "red" },
  ]);
  const st = { summary: "Pernyataan rentang", alignment: "sejalan", officialSlug: OFF, date: D2 };
  await insert("statements", [
    { editionDate: D1, no: 1, ...st },
    { editionDate: D2, no: 1, ...st }, // the same statement in a newer register
    { editionDate: D1, no: 2, ...st, summary: "Di luar rentang", date: "2003-03-15" },
  ]);
  await insert("articles", [
    article(1, "2003-03-31T08:00:00+07:00"), // D1
    article(2, `${D1}T06:59:00+07:00`), // D1
    article(3, `${D1}T07:00:00+07:00`, B), // D2
    article(4, `${D3}T12:00:00+07:00`), // D4
    article(5, `${D4}T07:00:00+07:00`), // after the window
    article(6, "2003-03-31T06:00:00+07:00"), // before the window
  ]);
});

afterAll(async () => {
  await cleanup();
  await sql.end();
});

describe("resolvePageRange", () => {
  it("resolves a custom range with its coverage and article window", async () => {
    const r = await resolvePageRange({ from: D1, to: D4 }, sql);
    expect(r).toMatchObject({ state: { mode: "range", from: D1, to: D4 }, span: SPAN, coverage: { available: 3, total: 4 } });
    expect(r!.window).toEqual(WIN);
  });

  it("resolves a preset ending at ?d", async () => {
    const r = await resolvePageRange({ r: "3d", d: D4 }, sql);
    expect(r).toMatchObject({ state: { mode: "range", from: D2, to: D4, preset: "3d" }, coverage: { available: 2, total: 3 } });
  });

  it("keeps day mode for ?d", async () => {
    const r = await resolvePageRange({ d: D2 }, sql);
    expect(r).toMatchObject({ state: { mode: "day", date: D2 }, span: { from: D2, to: D2 } });
  });
});

describe("editionsIn", () => {
  it("lists the span's editions oldest first with their kind", async () => {
    expect(await editionsIn(SPAN, sql)).toEqual([
      { date: D1, kind: "curated" },
      { date: D2, kind: "pipeline" },
      { date: D4, kind: "pipeline" },
    ]);
  });
});

describe("issueSeries", () => {
  it("aggregates each issue over its snapshot days only", async () => {
    const { days, issues } = await issueSeries(SPAN, sql);
    expect(days).toEqual([D1, D2, D4]);
    const a = issues.find((i) => i.key === A)!;
    expect(a).toEqual({
      key: A,
      label: "Alpha",
      points: [
        { date: D1, vm: 60, tier: "gold" },
        { date: D2, vm: 80, tier: "red" },
        { date: D4, vm: 75, tier: "red" },
      ],
      latest: { date: D4, vm: 75, tier: "red", level: "siaga" },
      avgVm: 71.7,
      peak: { vm: 80, date: D2 },
      daysTinggi: 2,
      delta: 15,
    });
    expect(issues.find((i) => i.key === B)).toMatchObject({ label: "Beta Rentang", avgVm: 40, delta: null, daysTinggi: 0 });
    expect(issues.findIndex((i) => i.key === A)).toBeLessThan(issues.findIndex((i) => i.key === B));
  });
});

describe("articleStats", () => {
  it("counts the window's articles per news day, outlet and issue", async () => {
    const s = await articleStats({ span: SPAN, window: WIN }, { perIssue: 1 }, sql);
    expect(s.perDay).toEqual([
      { date: D1, articles: 2 },
      { date: D2, articles: 1 },
      { date: D4, articles: 1 },
    ]);
    expect(s.total).toBe(4);
    expect(s.outlets).toEqual([
      { outlet: "Zzrg Dua", articles: 2 },
      { outlet: "Zzrg Satu", articles: 2 },
    ]);
    expect(s.issues.map((g) => [g.key, g.total, g.articles.map((a) => a.title)])).toEqual([
      [A, 3, ["Berita rg 4"]],
      [B, 1, ["Berita rg 3"]],
    ]);
  });

  it("puts articles after the last day's 07.00 (the latest edition runs to now) on that day", async () => {
    const s = await articleStats({ span: { from: D1, to: D2 }, window: WIN }, {}, sql);
    expect(s.perDay.at(-1)).toEqual({ date: D2, articles: 2 });
  });
});

describe("statementsIn", () => {
  it("lists statements made in the span once, from the newest register", async () => {
    const rows = await statementsIn(SPAN, sql);
    const mine = rows.filter((r) => r.officialSlug === OFF);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ date: D2, editionDate: D2, officialName: "Zara Rentangwati", summary: "Pernyataan rentang" });
  });
});
