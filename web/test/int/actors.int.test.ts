import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { requireEnv } from "../../scripts/env";
import { matchActor } from "@/components/issues/actorDb";
import { fmtSigned } from "@/lib/format";

// The query modules use the app pool (DATABASE_URL): point it at bakom_test before importing them.
process.env.DATABASE_URL = requireEnv("TEST_DATABASE_URL");
const { getActorProfile, loadActorData } = await import("@/lib/queries/actors");
const { sql } = await import("@/lib/db");
type PageRange = import("@/lib/queries/range").PageRange;

/** Actor database + profile from real tables. Fixtures on 2001-03-0x with `zz-ac` keys. */
const D = "2001-03-02";
const INST = "ZZAC";
const OFF = "zz-ac-pejabat";
const ISSUE = "zz-ac-isu";
const SRC = "pipeline:zz-ac";
const at = (h: number) => new Date(`2001-03-01T${String(h).padStart(2, "0")}:00:00Z`);

const page: PageRange = {
  state: { mode: "day", date: D },
  span: { from: D, to: D },
  first: D,
  latest: D,
  coverage: { available: 1, total: 1 },
  window: { from: new Date("2001-03-01T00:00:00Z"), to: new Date("2001-03-02T00:00:00Z") },
};

async function cleanup() {
  await sql`delete from articles where source = ${SRC}`;
  for (const t of ["statements", "official_sentiment", "recommendations", "kl_topic_edges"]) await sql`delete from ${sql(t)} where edition_date = ${D}`;
  await sql`delete from editions where date = ${D}`;
  await sql`delete from officials where slug = ${OFF}`;
  await sql`delete from institutions where abbr = ${INST}`;
  await sql`delete from issues where key = ${ISSUE}`;
}

beforeAll(async () => {
  await cleanup();
  await sql`insert into editions ${sql({ date: D })}`;
  await sql`insert into issues ${sql({ key: ISSUE, name: "Isu uji aktor", kind: "issue" })}`;
  await sql`insert into institutions ${sql({ abbr: INST, name: "Badan Uji Zzaktor", type: "lembaga" })}`;
  await sql`insert into officials ${sql({ slug: OFF, name: "Zulkarnaen Ujiaktor", position: "Kepala ZZAC", institutionAbbr: INST })}`;
  for (const [no, alignment] of [[1, "menekan"], [2, "menekan"], [3, "sejalan"]] as const) {
    await sql`insert into statements ${sql({ editionDate: D, no, date: "2001-03-01", officialSlug: OFF, summary: `Pernyataan ${no}`, alignment, isTrigger: no === 1, outlets: ["Media Zz"] })}`;
  }
  const articles = [
    { title: "Zulkarnaen Ujiaktor bicara soal isu uji", issueKey: ISSUE, sentiment: "negatif", h: 3 },
    { title: "Kepala ZZAC: Zulkarnaen Ujiaktor tinjau lokasi", issueKey: ISSUE, sentiment: "positif", h: 5 },
    { title: "Zulkarnaen  Ujiaktor lagi", issueKey: null, sentiment: null, h: 7 },
    { title: "ZZAC rilis data", issueKey: ISSUE, sentiment: null, h: 9 },
    { title: "Di luar jendela: Zulkarnaen Ujiaktor", issueKey: null, sentiment: null, h: -1 },
  ];
  for (const [i, a] of articles.entries()) {
    const published = a.h < 0 ? new Date("2001-02-20T00:00:00Z") : at(a.h);
    await sql`insert into articles ${sql({ title: a.title, url: `https://zz.test/${i}`, outlet: "Media Zz", publishedAt: published, issueKey: a.issueKey, sentiment: a.sentiment, source: SRC, rawId: `zz-ac-${i}` })}`;
  }
  await sql`insert into official_sentiment ${sql({ editionDate: D, scope: "umum", officialSlug: OFF, netNews: -20, n: 12 })}`;
  await sql`insert into recommendations ${sql({ editionDate: D, priority: "P1", action: "Briefing data ke media", actors: [INST], sortOrder: 1 })}`;
  await sql`insert into kl_topic_edges ${sql({ editionDate: D, scope: "umum", sourceAbbr: INST, targetKind: "topik", target: "Topik uji", weight: 30 })}`;
});

afterAll(async () => {
  await cleanup();
  await sql.end();
});

describe("loadActorData", () => {
  it("counts window mentions, classifies from the register and links issues", async () => {
    const data = await loadActorData(page);
    const off = data.actors.find((a) => a.key === `o:${OFF}`);
    expect(off).toMatchObject({ kind: "pejabat", stance: "kontra", statements: 3, mentions: 3, counts: { kontra: 2, netral: 0, pro: 1 } });
    expect(off?.issues).toEqual([{ key: ISSUE, label: "Isu uji aktor", statements: 0, articles: 2 }]);
    expect(off?.risk?.kontraShare).toBeCloseTo(2 / 3);
    expect(data.actors.find((a) => a.key === `i:${INST}`)).toMatchObject({ kind: "instansi", mentions: 2, stance: "netral", risk: null });
    expect(data.registerDate).toBe(D);
    expect(data.kl).toEqual({ date: D, edges: [{ source: `i:${INST}`, kind: "topik", target: "Topik uji", weight: 30 }] });
  });
});

describe("getActorProfile", () => {
  it("assembles the report from the actor's own rows only", async () => {
    const data = await loadActorData(page);
    const m = matchActor(data.actors, "zulkarnaen ujiaktor");
    expect(m.kind).toBe("found");
    if (m.kind !== "found") return;
    const r = await getActorProfile(data, m.actor);
    expect(r.sections).toHaveLength(21);
    expect(r.sentiment).toMatchObject({ positif: 1, negatif: 1, labelled: 2, net: 0, interim: true });
    const sikap = r.sections.find((s) => s.id === "sikap")!;
    expect(sikap.blocks.some((b) => b.t === "table" && b.rows[0][1] === fmtSigned(-20, { digits: 0 }))).toBe(true);
    const episode = r.sections.find((s) => s.id === "episode")!;
    expect(episode.blocks[0]).toMatchObject({ t: "table", rows: [["1 Mar 2001", "Pernyataan 1", "Media Zz"]] });
    // Arahan naming the official's institution, and the institution's curated topic, reach the profile.
    expect(r.sections.find((s) => s.id === "arahan")?.blocks[0]).toMatchObject({ t: "table", rows: [["Briefing data ke media", "—", INST]] });
    expect(r.ego.neighbours.map((n) => n.id)).toEqual([`issue:${ISSUE}`, `co:${INST}`]);
  });
});
