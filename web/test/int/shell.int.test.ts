import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { requireEnv } from "../../scripts/env";
import { createSql } from "@/lib/db-core";
import { shellSnapshot } from "@/lib/queries/shell";

/** Top-bar status + ticker + module signals for one edition. Fixtures on 2003-05-xx with `zz-sh-` keys. */
const sql = createSql(requireEnv("TEST_DATABASE_URL"), { max: 2 });
const [D1, D2] = ["2003-05-01", "2003-05-02"];
const KEYS = Array.from({ length: 10 }, (_, i) => `zz-sh-${i}`);
const PROG = "zz-sh-prog";

async function cleanup() {
  await sql`delete from program_snapshots where program_key = ${PROG}`;
  await sql`delete from programs where key = ${PROG}`;
  await sql`delete from editions where date in (${D1}, ${D2})`;
  await sql`delete from issues where key = any(${KEYS})`;
}

beforeAll(async () => {
  await cleanup();
  for (const key of KEYS) await sql`insert into issues ${sql({ key, name: `Isu ${key}`, kind: "issue" })}`;
  await sql`insert into editions ${sql({ date: D1, statusNote: "Dua isu naik" })}`;
  await sql`insert into editions ${sql({ date: D2, provenance: sql.json({ pipeline: "test" }) })}`;
  // D1: ten issues; one Siaga with a low VM must still lead the ticker.
  for (const [i, key] of KEYS.entries()) {
    const level = i === 9 ? "siaga" : i < 3 ? "waspada" : null;
    await sql`insert into issue_snapshots ${sql({ editionDate: D1, issueKey: key, vm: 90 - i * 5, tier: i < 2 ? "red" : "grey", level })}`;
  }
  await sql`insert into issue_snapshots ${sql({ editionDate: D2, issueKey: KEYS[0], vm: 40, tier: "grey" })}`;
  await sql`insert into programs ${sql({ key: PROG, name: "Program uji" })}`;
  await sql`insert into program_snapshots ${sql({ editionDate: D1, programKey: PROG, level: "siaga" })}`;
});

afterAll(async () => {
  await cleanup();
  await sql.end();
});

describe("shellSnapshot", () => {
  it("derives the level, ranks eight issues of every level and flags modules", async () => {
    const snap = await shellSnapshot(D1, sql);
    expect(snap?.status).toMatchObject({ date: D1, kind: "curated", level: "siaga", note: "Dua isu naik", asOf: null });
    expect(snap?.ticker).toHaveLength(8);
    expect(snap?.ticker.map((t) => t.key).slice(0, 4)).toEqual([KEYS[9], KEYS[0], KEYS[1], KEYS[2]]);
    expect(snap?.ticker[0]).toMatchObject({ vm: 45, level: "siaga", href: `/isu/${KEYS[9]}?d=${D1}` });
    expect(snap?.signals).toEqual(["/", "/isu", "/program"]);
  });

  it("reports a pipeline edition without a level, and null for a missing date", async () => {
    const snap = await shellSnapshot(D2, sql);
    expect(snap?.status).toMatchObject({ kind: "pipeline", level: null });
    expect(snap?.ticker.map((t) => t.key)).toEqual([KEYS[0]]);
    expect(snap?.signals).toEqual([]);
    expect(await shellSnapshot("2003-05-03", sql)).toBeNull();
  });
});
