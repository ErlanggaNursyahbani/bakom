import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { requireEnv } from "../../scripts/env";
import { createSql } from "@/lib/db-core";
import { getProvinceMap } from "@/lib/queries/geo";

/** Fixtures on 2001-02-0x with `zz-geo-` keys so they never collide with other suites. */
const sql = createSql(requireEnv("TEST_DATABASE_URL"), { max: 2 });
const K = "zz-geo-asap";
const Q = "zz-geo-sepi";
const win = { from: new Date("2001-02-01T07:00:00+07:00"), to: new Date("2001-02-02T07:00:00+07:00") };

async function cleanup() {
  await sql`delete from articles where raw_id like 'zz-geo-%'`;
  await sql`delete from issues where key in (${K}, ${Q})`;
}

beforeAll(async () => {
  await cleanup();
  await sql`insert into issues (key, name, kind) values (${K}, 'Asap', 'issue'), (${Q}, 'Sepi', 'issue')`;
  const rows = [
    { title: "Kabut asap Pekanbaru", snippet: "JAKARTA - Sekolah di Riau libur.", issue: K, at: "2001-02-01T10:00:00+07:00", source: "pipeline:rss", sentiment: "negatif" },
    { title: "Asap sampai Jambi", snippet: null, issue: K, at: "2001-02-01T12:00:00+07:00", source: "pipeline:gnews", sentiment: null },
    { title: "Harga cabai di Bandung", snippet: null, issue: null, at: "2001-02-01T13:00:00+07:00", source: "pipeline:rss", sentiment: "positif" },
    { title: "Di luar jendela: Medan", snippet: null, issue: K, at: "2001-02-02T08:00:00+07:00", source: "pipeline:rss", sentiment: null },
    { title: "Bukan pipeline: Bali", snippet: null, issue: K, at: "2001-02-01T10:00:00+07:00", source: "manual", sentiment: null },
  ];
  for (const [i, r] of rows.entries()) {
    await sql`
      insert into articles (title, snippet, issue_key, published_at, source, raw_id, sentiment)
      values (${r.title}, ${r.snippet}, ${r.issue}, ${new Date(r.at)}, ${r.source}, ${`zz-geo-${i}`}, ${r.sentiment})`;
  }
});

afterAll(async () => {
  await cleanup();
  await sql.end();
});

describe("getProvinceMap", () => {
  it("scans only pipeline articles in the window and counts provinces per layer", async () => {
    const m = await getProvinceMap(win, [{ key: K, label: "Asap" }, { key: Q, label: "Sepi" }], sql);
    expect(m.scanned).toBe(3);
    const [all, asap] = m.layers;
    expect(all.provinces.map((p) => [p.key, p.articles])).toEqual([
      ["jambi", 1],
      ["jawa-barat", 1],
      ["riau", 1],
    ]);
    expect(all.provinces.find((p) => p.key === "riau")).toMatchObject({ labelled: 1, negatif: 1, net: null });
    expect(all.provinces.find((p) => p.key === "riau")!.issues).toEqual([{ key: K, label: "Asap", articles: 1 }]);
    expect(asap).toMatchObject({ key: K, located: 2 });
  });

  it("drops a hot issue layer with no located article", async () => {
    const m = await getProvinceMap(win, [{ key: Q, label: "Sepi" }], sql);
    expect(m.layers.map((l) => l.key)).toEqual(["semua"]);
  });
});
