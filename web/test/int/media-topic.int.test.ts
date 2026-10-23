import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { requireEnv } from "../../scripts/env";

// The query modules use the app pool (DATABASE_URL): point it at bakom_test before importing them.
process.env.DATABASE_URL = requireEnv("TEST_DATABASE_URL");
const topic = await import("@/lib/queries/media-topic");
const { sql } = await import("@/lib/db");

/** Fixtures live on 2002-03-0x dates and `zz-mt` keys so they never collide with other suites. */
const D = "2002-03-02";
const ISSUE = "zz-mt-isu";
const ISSUE2 = "zz-mt-isu2";
const SRC = "pipeline:zz-mt";
const win = { from: new Date("2002-03-01T00:00:00Z"), to: new Date("2002-03-03T00:00:00Z") };
const at = (h: number) => new Date(Date.UTC(2002, 2, 2, h));
const jev = { label: { model: "jev-typesafe" } };

async function insert(table: string, rows: Record<string, unknown>[]) {
  for (const r of rows) await sql`insert into ${sql(table)} ${sql(r as Record<string, string>)}`;
}

function article(n: number, extra: Record<string, unknown>) {
  return { source: SRC, rawId: `zz-mt-${n}`, url: `https://zz-mt.test/${n}`, publishedAt: at(n % 20), ...extra };
}

async function cleanup() {
  await sql`delete from social_posts where external_id like 'zz-mt-%'`;
  await sql`delete from articles where source = ${SRC}`;
  await sql`delete from editions where date = ${D}`;
  await sql`delete from issues where key in (${ISSUE}, ${ISSUE2})`;
}

beforeAll(async () => {
  await cleanup();
  await insert("issues", [
    { key: ISSUE, name: "Kabut asap uji", shortName: "Asap uji" },
    { key: ISSUE2, name: "Isu kedua uji" },
  ]);
  await insert("editions", [{ date: D, headline: "Uji" }]);
  await insert("issue_snapshots", [{ editionDate: D, issueKey: ISSUE, vm: 80 }]);
  await insert("articles", [
    article(1, { title: "Kabut asap Riau memburuk - Kompas.com", outlet: "Kompas.com", issueKey: ISSUE, sentiment: "negatif", provenance: jev }),
    article(2, { title: "Kabut asap kian pekat", outlet: "Kompas.com", issueKey: ISSUE, sentiment: "negatif", provenance: jev }),
    article(3, { title: "BNPB padamkan titik api", snippet: "kabut asap berkurang", outlet: "Kementerian Kehutanan", issueKey: ISSUE, sentiment: "positif", provenance: jev }),
    article(4, { title: "Kabut asap menipis", outlet: "detikcom", issueKey: ISSUE, sentiment: "negatif", provenance: { label: { model: "claude" } } }),
    article(5, { title: "Isu lain sama sekali", outlet: "detikcom", issueKey: ISSUE2, sentiment: "positif", provenance: jev }),
    article(6, { title: "Pengasapan ikan tradisional", outlet: "detikcom" }),
  ]);
  await insert("social_posts", [
    { platform: "x", externalId: "zz-mt-1", text: "kabut asap lagi", authorHash: "h", publishedAt: at(5), provenance: {} },
    { platform: "x", externalId: "zz-mt-2", text: "tidak terkait", authorHash: "h", publishedAt: at(6), provenance: {} },
  ]);
});

afterAll(async () => {
  await cleanup();
  await sql.end();
});

describe("listEvidence", () => {
  it("counts every chip and keeps at most two items per issue", async () => {
    const e = await topic.listEvidence(win, "semua", 12);
    expect(e.counts).toEqual({ semua: 5, berita: 4, portal: 1, pro: 2, kontra: 3 });
    expect(e.items.filter((i) => i.issueKey === ISSUE)).toHaveLength(2);
    expect(e.items.map((i) => i.issueKey)).toContain(ISSUE2);
  });
  it("filters to official portals and to tone", async () => {
    expect((await topic.listEvidence(win, "portal", 12)).items.map((i) => i.outlet)).toEqual(["Kementerian Kehutanan"]);
    const kontra = await topic.listEvidence(win, "kontra", 12);
    expect(kontra.items.every((i) => i.sentiment === "negatif")).toBe(true);
  });
});

describe("listHotKeywords", () => {
  it("returns the most frequent headline bigram, outlet suffix stripped", async () => {
    const k = await topic.listHotKeywords(win, 3);
    expect(k[0]).toBe("kabut asap");
    expect(k.join(" ")).not.toContain("kompas");
  });
});

describe("analyzeTopic", () => {
  it("matches word starts in title or snippet and summarises the hits", async () => {
    const r = await topic.analyzeTopic(win, ["kabut", "asap"], D);
    // "Pengasapan" does not start with "asap": not a hit.
    expect(r.articles).toBe(4);
    // Only Jev labels count toward the net: 2 negative + 1 positive.
    expect([r.labelled, r.pos, r.neg]).toEqual([3, 1, 2]);
    expect(r.outlets[0]).toEqual({ outlet: "Kompas.com", articles: 2 });
    expect(r.issues).toEqual([{ key: ISSUE, label: "Asap uji", articles: 4, vm: 80, vmDate: D }]);
    expect(r.latest).toHaveLength(4);
    expect(r.socialInWindow).toBe(2);
    expect(r.social).toEqual([{ platform: "x", posts: 1 }]);
  });
  it("finds nothing for an unknown term", async () => {
    const r = await topic.analyzeTopic(win, ["zzzunik"], D);
    expect(r.articles).toBe(0);
    expect(r.issues).toEqual([]);
  });
});
