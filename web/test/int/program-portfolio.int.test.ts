import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { requireEnv } from "../../scripts/env";

process.env.DATABASE_URL = requireEnv("TEST_DATABASE_URL");
const programs = await import("@/lib/queries/programs");
const { sql } = await import("@/lib/db");

/** Own date and `zz-pf-` keys so this never collides with other suites. */
const D = "2002-04-04";
const ISSUE = "zz-pf-isu";
const LINKED = "zz-pf-prog";
const LONE = "zz-pf-tanpa-isu";

async function cleanup() {
  await sql`delete from editions where date = ${D}`;
  await sql`delete from programs where key in (${LINKED}, ${LONE})`;
  await sql`delete from issues where key = ${ISSUE}`;
}

beforeAll(async () => {
  await cleanup();
  await sql`insert into issues (key, name, kind) values (${ISSUE}, 'Isu Portofolio', 'program')`;
  await sql`insert into editions (date, headline) values (${D}, 'Uji portofolio')`;
  await sql`insert into programs (key, name, issue_key) values (${LINKED}, 'Program Terhubung', ${ISSUE}), (${LONE}, 'Program Lepas', null)`;
  await sql`insert into issue_snapshots (edition_date, issue_key, vm, level, pro_pct, kontra_pct, provenance)
    values (${D}, ${ISSUE}, 64.5, 'siaga', 30, 55.5, ${sql.json({ pipeline: "score", labelled: 12 })})`;
});

afterAll(async () => {
  await cleanup();
  await sql.end();
});

describe("listProgramIssues (bakom_test)", () => {
  it("joins each program to its linked issue's snapshot of the day, with the labelled count", async () => {
    const rows = await programs.listProgramIssues(D);
    expect(rows.find((r) => r.key === LINKED)).toEqual({
      key: LINKED,
      name: "Program Terhubung",
      issueKey: ISSUE,
      issueName: "Isu Portofolio",
      vm: 64.5,
      proPct: 30,
      kontraPct: 55.5,
      level: "siaga",
      labelled: 12,
    });
    expect(rows.find((r) => r.key === LONE)).toMatchObject({ issueKey: null, issueName: null, vm: null, labelled: null });
  });

  it("leaves the snapshot fields null on a day without one", async () => {
    const row = (await programs.listProgramIssues("2002-04-05")).find((r) => r.key === LINKED);
    expect(row).toMatchObject({ issueName: "Isu Portofolio", vm: null, proPct: null, kontraPct: null, labelled: null });
  });
});
