import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { requireEnv } from "../../scripts/env";

// The query modules use the app pool (DATABASE_URL): point it at bakom_test before importing them.
process.env.DATABASE_URL = requireEnv("TEST_DATABASE_URL");
const people = await import("@/lib/queries/people");
const media = await import("@/lib/queries/media");
const programs = await import("@/lib/queries/programs");
const { sql } = await import("@/lib/db");

/** Fixtures live on 2002-02-0x dates and `zz-pmp-` keys so they never collide with other suites. */
const D = "2002-02-02";
const INST = "zz-pmp Inst";
const OFF = "zz-pmp-pejabat";
const ISSUE = "zz-pmp-isu";
const PROG = "zz-pmp-prog";
const OUTLET = "zz-pmp Media";
const SRC = "test:pmp";

async function insert(table: string, rows: Record<string, unknown>[]) {
  for (const r of rows) await sql`insert into ${sql(table)} ${sql(r as Record<string, string>)}`;
}

async function cleanup() {
  await sql`delete from social_posts where external_id like 'zz-pmp-%'`;
  await sql`delete from articles where source = ${SRC}`;
  await sql`delete from series where series_key like 'vm-kl-zzpmp:%' or series_key like ${`${PROG}-%`}`;
  await sql`delete from editions where date = ${D}`;
  await sql`delete from programs where key = ${PROG}`;
  await sql`delete from officials where slug = ${OFF}`;
  await sql`delete from institutions where abbr = ${INST}`;
  await sql`delete from media_outlets where name = ${OUTLET}`;
  await sql`delete from issues where key = ${ISSUE}`;
}

beforeAll(async () => {
  await cleanup();
  await insert("issues", [{ key: ISSUE, name: "Isu uji", kind: "program" }]);
  await insert("editions", [{ date: D, headline: "Uji" }]);
  await insert("institutions", [{ abbr: INST, name: "Instansi Uji", type: "lembaga" }]);
  await insert("officials", [
    {
      slug: OFF,
      name: "Pejabat Uji",
      position: "Kepala",
      institutionAbbr: INST,
      group: "eksekutif_pusat",
    },
  ]);
  await insert("statements", [
    {
      editionDate: D,
      no: 1,
      date: "2002-02-01",
      officialSlug: OFF,
      institutionAbbr: INST,
      cluster: "status-karhutla",
      summary: "Satu",
      alignment: "sejalan",
    },
    {
      editionDate: D,
      no: 2,
      date: "2002-02-02",
      officialSlug: OFF,
      institutionAbbr: INST,
      cluster: "status-karhutla",
      summary: "Dua",
      alignment: "menekan",
      isNew: true,
    },
    {
      editionDate: D,
      no: 3,
      date: "2002-02-02",
      speakerName: "Unit Uji",
      institutionAbbr: INST,
      summary: "Tiga",
      alignment: "perlu_diselaraskan",
    },
  ]);
  await insert("official_sentiment", [
    { editionDate: D, officialSlug: OFF, scope: "umum", netNews: -20, n: 5 },
    {
      editionDate: D,
      officialSlug: OFF,
      scope: "karhutla",
      netComments: -90.5,
    },
    {
      editionDate: D,
      institutionAbbr: INST,
      scope: "karhutla",
      netComments: -40,
    },
  ]);
  // vm-kl-<topic>:<slug>: two days -> latest value + its predecessor.
  await insert("series", [
    {
      seriesKey: "vm-kl-zzpmp:zz-pmp-inst",
      ts: new Date("2002-02-01T00:00:00+07:00"),
      value: 70,
    },
    {
      seriesKey: "vm-kl-zzpmp:zz-pmp-inst",
      ts: new Date("2002-02-02T00:00:00+07:00"),
      value: 80,
    },
    {
      seriesKey: "vm-kl-zzpmp:zz-pmp-inst",
      ts: new Date("2002-02-03T00:00:00+07:00"),
      value: 99,
    }, // after the edition: ignored
    {
      seriesKey: `${PROG}-score-narasi-harian`,
      ts: new Date("2002-02-01T00:00:00+07:00"),
      value: 10,
    },
    {
      seriesKey: `${PROG}-score-narasi-harian`,
      ts: new Date("2002-02-02T00:00:00+07:00"),
      value: 15,
    },
  ]);
  await insert("media_outlets", [{ name: OUTLET, type: "publik" }]);
  await insert("outlet_stats", [
    {
      editionDate: D,
      scope: "zzpmp",
      outlet: OUTLET,
      score: 40,
      volumeRank: 1,
    },
  ]);
  await insert("clusters", [
    {
      editionDate: D,
      key: "zz-pmp-klaster",
      scope: "zzpmp",
      name: "Klaster uji",
      score: -10,
      sharePct: 12.5,
      issueKey: ISSUE,
    },
  ]);
  await insert("articles", [
    {
      title: "Artikel kunci",
      isKey: true,
      publishedAt: new Date("2002-02-02T06:00:00+07:00"),
      clusterKey: "zz-pmp-klaster",
      source: SRC,
      rawId: "1",
      sentiment: "negatif",
    },
    {
      title: "Bukan kunci",
      isKey: false,
      publishedAt: new Date("2002-02-02T06:00:00+07:00"),
      source: SRC,
      rawId: "2",
    },
    {
      title: "Terlalu baru",
      isKey: true,
      publishedAt: new Date("2002-02-03T00:30:00+07:00"),
      source: SRC,
      rawId: "3",
    },
  ]);
  await insert("programs", [{ key: PROG, name: "Program Uji", issueKey: ISSUE }]);
  await insert("program_snapshots", [
    {
      editionDate: D,
      programKey: PROG,
      socialPro: 30,
      socialKontra: 70,
      newsVerdict: "cenderung negatif",
      vm: 66,
      level: "siaga",
      subtopics: sql.json([{ label: "A", sentiment: "negatif" }]),
    },
  ]);
  await insert("recommendations", [
    {
      editionDate: D,
      issueKey: ISSUE,
      priority: "P2",
      action: "Kedua",
      product: "daily",
      sortOrder: 1,
      actors: [INST],
    },
    {
      editionDate: D,
      issueKey: ISSUE,
      priority: "P1",
      action: "Pertama",
      product: "daily",
      sortOrder: 2,
    },
  ]);
});

afterAll(async () => {
  await cleanup();
  await sql.end();
});

describe("people queries (bakom_test)", () => {
  it("lists statements newest first with the official's name joined", async () => {
    const rows = await people.listStatements(D);
    expect(rows.map((r) => r.no)).toEqual([3, 2, 1]);
    expect(rows[1]).toMatchObject({
      officialName: "Pejabat Uji",
      alignment: "menekan",
      isNew: true,
      outlets: [],
      urls: [],
    });
    expect(rows[0].officialName).toBeNull();
  });

  it("keeps news and comment sentiment separate and counts statements per official", async () => {
    const st = await people.listStatements(D);
    const off = (await people.listOfficials(D, st)).find((o) => o.slug === OFF);
    expect(off).toMatchObject({
      news: { value: -20, scope: "umum" },
      comments: { value: -90.5, scope: "karhutla" },
    });
    expect(off?.counts).toMatchObject({ sejalan: 1, menekan: 1, total: 2 });
  });

  it("attaches the institution VM up to the edition day and institutional sentiment", async () => {
    const st = await people.listStatements(D);
    const inst = (await people.listInstitutions(D, st)).find((i) => i.abbr === INST);
    expect(inst?.vm).toEqual({ topic: "zzpmp", vm: 80, prev: 70 });
    expect(inst?.comments).toEqual({ value: -40, scope: "karhutla" });
    expect(inst?.counts.total).toBe(3);
    expect(inst?.officials).toBe(1);
  });

  it("lists the statements dated inside a range with their register", async () => {
    const rows = await people.listStatementsIn({ from: "2002-02-02", to: "2002-02-02" });
    expect(rows.map((r) => r.summary).sort()).toEqual(["Dua", "Tiga"]);
    expect(rows[0]).toMatchObject({ editionDate: D, institutionAbbr: INST, urls: [] });
    expect(rows.find((r) => r.summary === "Dua")).toMatchObject({ no: 2, officialName: "Pejabat Uji", isNew: true });
    expect(await people.listStatementsIn({ from: "2002-01-01", to: "2002-01-31" })).toEqual([]);
  });

  it("returns an official profile and null for unknown slugs", async () => {
    const o = await people.getOfficial(D, OFF);
    expect(o?.institutionName).toBe("Instansi Uji");
    expect(o?.sentiment.map((s) => s.scope)).toEqual(["karhutla", "umum"]);
    expect(o?.statements.map((s) => s.no)).toEqual([2, 1]);
    expect(await people.getOfficial(D, "zz-pmp-nobody")).toBeNull();
    expect((await people.getInstitution(D, INST))?.officials.map((x) => x.slug)).toEqual([OFF]);
  });
});

describe("media queries (bakom_test)", () => {
  it("lists scopes, clusters and outlets of the edition", async () => {
    expect(await media.listMediaScopes(D)).toEqual(["zzpmp"]);
    expect((await media.listClusters(D, "zzpmp"))[0]).toMatchObject({
      name: "Klaster uji",
      score: -10,
      sharePct: 12.5,
    });
    expect((await media.listOutlets(D, "zzpmp"))[0]).toMatchObject({
      outlet: OUTLET,
      type: "publik",
      score: 40,
    });
  });

  it("returns key articles inside the WIB window with their cluster scope", async () => {
    const rows = (await media.listKeyArticles(D)).filter(
      (a) => a.title.startsWith("Artikel") || a.title.startsWith("Terlalu") || a.title.startsWith("Bukan"),
    );
    expect(rows.map((a) => a.title)).toEqual(["Artikel kunci"]);
    expect(rows[0].clusterScope).toBe("zzpmp");
  });

  it("buckets series points by WIB day", async () => {
    const w = await media.getSeriesWindow([`${PROG}-score-narasi-harian`], D, 7);
    expect(w.points.get(`${PROG}-score-narasi-harian`)).toEqual([
      { day: "2002-02-01", value: 10 },
      { day: "2002-02-02", value: 15 },
    ]);
  });
});

describe("social media query (bakom_test)", () => {
  const win = { from: new Date("2002-02-01T00:00:00Z"), to: new Date("2002-02-03T00:00:00Z") };
  const post = (id: string, platform: string, likes: number | null, issueKey: string | null) => ({
    platform,
    externalId: id,
    text: `teks ${id}`,
    authorHash: "w_test",
    publishedAt: "2002-02-02T01:00:00Z",
    likes,
    issueKey,
    provenance: sql.json({ actor: "test" }),
  });

  it("is empty (no crash) for a window without posts", async () => {
    expect(await media.getSocialWatch(win, 5)).toEqual({ total: 0, tagged: 0, platforms: [], top: [] });
  });

  it("counts posts per platform and lists the most engaged first, citizens without a handle", async () => {
    await insert("social_posts", [
      post("zz-pmp-1", "tiktok", 10, ISSUE),
      post("zz-pmp-2", "tiktok", 500, null),
      post("zz-pmp-3", "instagram", null, ISSUE),
    ]);
    const w = await media.getSocialWatch(win, 2);
    expect(w.total).toBe(3);
    expect(w.tagged).toBe(2);
    expect(w.platforms).toEqual([
      { platform: "tiktok", posts: 2, tagged: 1 },
      { platform: "instagram", posts: 1, tagged: 1 },
    ]);
    expect(w.top.map((p) => [p.engagement, p.author])).toEqual([
      [500, "Akun warga"],
      [10, "Akun warga"],
    ]);
    expect(w.top[1].issueLabel).toBe("Isu uji");
  });

  it("accepts the X, Facebook, YouTube and Threads rows (migration 017)", async () => {
    await insert("social_posts", [
      post("zz-pmp-4", "x", 3, null),
      post("zz-pmp-5", "facebook", 4, ISSUE),
      post("zz-pmp-6", "youtube", 5, null),
      post("zz-pmp-7", "threads", 6, null),
    ]);
    const { platforms } = await media.getSocialWatch(win, 10);
    const added = platforms.filter((p) => ["x", "facebook", "youtube", "threads"].includes(p.platform));
    expect(added.map((p) => [p.platform, p.posts]).sort()).toEqual([
      ["facebook", 1],
      ["threads", 1],
      ["x", 1],
      ["youtube", 1],
    ]);
  });
});

describe("program queries (bakom_test)", () => {
  it("lists programs and resolves one with its recommendations and score series", async () => {
    expect((await programs.listPrograms(D)).map((p) => p.key)).toContain(PROG);
    const p = await programs.getProgram(D, PROG);
    expect(p).toMatchObject({
      socialKontra: 70,
      level: "siaga",
      issueKey: ISSUE,
    });
    expect(p?.subtopics).toEqual([{ label: "A", sentiment: "negatif" }]);
    const recs = await programs.listProgramRecommendations(D, ISSUE);
    expect(recs.map((r) => r.action)).toEqual(["Pertama", "Kedua"]);
    expect(recs[1].actors).toEqual([INST]);
    expect((await programs.getProgramScoreSeries(D, PROG, 7)).points.map((x) => x.value)).toEqual([10, 15]);
    expect(await programs.getProgram(D, "zz-pmp-none")).toBeNull();
    expect(await programs.listProgramRecommendations(D, null)).toEqual([]);
    expect((await programs.listAllPrograms()).find((p) => p.key === PROG)).toEqual({ key: PROG, name: "Program Uji", issueKey: ISSUE });
  });
});
