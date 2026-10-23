import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { requireEnv } from "../../scripts/env";
import type { Capability, Role } from "@/lib/auth/capabilities";

// Server actions use the app pool (DATABASE_URL): point it at bakom_test before importing them.
process.env.DATABASE_URL = requireEnv("TEST_DATABASE_URL");

const current = {
  user: {
    id: "",
    email: "",
    name: "",
    role: "viewer" as Role,
    mfaEnabled: true,
    active: true,
    mustChangePassword: false,
  },
};
vi.mock("@/lib/auth", async () => {
  const { can } = await import("@/lib/auth/capabilities");
  return {
    requireUser: async () => current.user,
    requireCapability: async (cap: Capability) => {
      if (!can(current.user, cap)) throw new Error("NEXT_NOT_FOUND");
      return current.user;
    },
  };
});
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const { assignOrgAction, setOrgStatusAction } =
  await import("@/lib/org/actions");
const { orgMatrix } = await import("@/lib/queries/org");
const { sql } = await import("@/lib/db");
const { verifyAuditChain } = await import("@/lib/audit-core");

/** Fixtures on 2001-02-0x and `zz-org-` keys so they never collide with other suites. */
const D1 = "2001-02-01"; // curated: Arahan, statements, programs
const D2 = "2001-02-02"; // pipeline-only edition
const ISSUE = "zz-org-issue";
const PROGRAM = "zz-org-prog";
const tag = randomUUID().slice(0, 8);
const ids = { an: "", op: "" };
let arahanId = 0;

const as = (k: keyof typeof ids) => {
  current.user = {
    ...current.user,
    id: ids[k],
    role: k === "an" ? "analyst" : "operator",
  };
};

async function cleanup() {
  await sql`delete from editions where date in (${D1}, ${D2})`; // cascades to recs, statements, snapshots, org_actions
  await sql`delete from programs where key = ${PROGRAM}`;
  await sql`delete from issues where key = ${ISSUE}`;
  await sql`delete from institutions where abbr in ('ZZKEM', 'ZZDPR', 'ZZSG')`;
}

beforeAll(async () => {
  await cleanup();
  for (const k of ["an", "op"] as const) {
    const [u] = await sql<{ id: string }[]>`
      insert into users (email, name, role, password_hash)
      values (${`org-${k}-${tag}@bakom.test`}, ${`Uji ${k}`}, ${k === "an" ? "analyst" : "operator"}, 'x') returning id`;
    ids[k] = u.id;
  }
  await sql`insert into issues (key, name, short_name, kind) values (${ISSUE}, 'Isu Uji Org', 'Uji Org', 'program')`;
  await sql`insert into programs (key, name, issue_key) values (${PROGRAM}, 'Program Uji', ${ISSUE})`;
  await sql`insert into institutions (abbr, name, type) values
    ('ZZKEM', 'Kementerian Uji', 'kementerian'), ('ZZDPR', 'DPR Uji', 'legislatif'), ('ZZSG', 'Negara Uji', 'negara_lain')`;
  await sql`insert into editions (date, headline) values (${D1}, 'Kurasi'), (${D2}, 'Pipeline')`;
  const [r] = await sql<{ id: number }[]>`
    insert into recommendations (edition_date, issue_key, priority, timing, action, actors, product, kind, sort_order)
    values (${D1}, ${ISSUE}, 'P1', '1 Feb, 10.00 WIB', 'Koordinasi lintas K/L soal isu uji.', ${["ZZKEM"]}, 'daily', 'arahan_ringkas', 1)
    returning id`;
  arahanId = r.id;
  await sql`insert into recommendations (edition_date, issue_key, priority, action, product, kind)
            values (${D1}, ${ISSUE}, 'P2', 'Jelaskan program uji.', 'daily', 'arahan_isu')`;
  await sql`insert into statements (edition_date, no, summary, institution_abbr, alignment, subtopic, is_new) values
    (${D1}, 1, 'a', 'ZZKEM', 'perlu_diselaraskan', 'Topik A', false),
    (${D1}, 2, 'b', 'ZZKEM', 'perlu_diselaraskan', 'Topik B', false),
    (${D1}, 3, 'c', 'ZZDPR', 'perlu_diselaraskan', 'Topik A', false),
    (${D1}, 4, 'd', 'ZZSG', 'menekan', 'Topik C', true),
    (${D1}, 5, 'e', 'ZZKEM', 'sejalan', 'Topik A', false)`;
  await sql`insert into program_snapshots (edition_date, program_key, level, vm) values (${D1}, ${PROGRAM}, 'siaga', 66)`;
});

afterAll(async () => {
  await cleanup();
  await sql`update users set active = false where email like ${`org-%-${tag}@bakom.test`}`;
  await sql.end();
});

describe("orgMatrix (derive from real edition data)", () => {
  it("derives Arahan, K/L, Siaga programs and the five report outputs, falling back to the curated edition", async () => {
    const m = await orgMatrix(D2, sql);
    expect(m.sources).toEqual({ arahan: D1, kl: D1, program: D1, laporan: D2 });
    const refs = m.items.map((i) => `${i.source}:${i.sourceRef}`);
    expect(refs).toEqual([
      `arahan:${arahanId}`,
      "kl:menekan:ZZSG",
      "laporan:daily",
      "kl:perlu_diselaraskan:ZZKEM",
      `program:${PROGRAM}`,
      "laporan:flash",
      "laporan:presiden",
      "laporan:program",
      "laporan:kl",
    ]);
    const arahan = m.items[0];
    expect(arahan).toMatchObject({
      editionDate: D1,
      pic: "integrasi",
      status: "baru",
      auto: true,
      id: null,
    });
    expect(arahan.dueAt.toISOString()).toBe("2001-02-01T03:00:00.000Z"); // "10.00" override: 08.00 + 2 h WIB
    expect(m.items.find((i) => i.source === "program")?.what).toBe(
      "Program Program Uji (Siaga): Jelaskan program uji.",
    );
    expect(m.items.find((i) => i.sourceRef === "daily")?.editionDate).toBe(D2);
  });
});

describe("Tugaskan and status (server actions)", () => {
  it("lets an Analyst assign a derived action with the server's own text, audited", async () => {
    as("an");
    const res = await assignOrgAction({
      editionDate: D1,
      source: "arahan",
      sourceRef: String(arahanId),
      what: "teks dari klien diabaikan",
      priority: "P3",
      pic: "narasi",
      support: "insight",
    });
    expect(res).toEqual({ ok: true });
    const [row] = await sql<
      {
        id: number;
        what: string;
        picUnit: string;
        supportUnits: string[];
        auto: boolean;
        priority: string;
        assignedBy: string;
      }[]
    >`
      select id, what, pic_unit, support_units, auto, priority, assigned_by from org_actions
      where edition_date = ${D1} and source = 'arahan' and source_ref = ${String(arahanId)}`;
    expect(row).toMatchObject({
      what: "Koordinasi lintas K/L soal isu uji.",
      picUnit: "narasi",
      supportUnits: ["insight"],
      auto: false,
      priority: "P1",
      assignedBy: ids.an,
    });
    const [a] = await sql<
      { meta: { pic: string } }[]
    >`select meta from audit_log where action = 'org.assign' and target_id = ${String(row.id)}`;
    expect(a.meta.pic).toBe("narasi");
    const m = await orgMatrix(D2, sql);
    expect(m.items[0]).toMatchObject({
      pic: "narasi",
      support: ["insight"],
      auto: false,
    });
  });

  it("stores an Isu kritis recommendation as sent and shows it in the matrix", async () => {
    as("an");
    const res = await assignOrgAction({
      editionDate: D2,
      source: "isu",
      sourceRef: `${ISSUE}:1`,
      what: "Siapkan FAQ isu uji.",
      isu: "Uji Org",
      priority: "P2",
      pic: "narasi",
    });
    expect(res).toEqual({ ok: true });
    const m = await orgMatrix(D2, sql);
    expect(m.items.find((i) => i.source === "isu")).toMatchObject({
      what: "Siapkan FAQ isu uji.",
      pic: "narasi",
      support: [],
      auto: false,
    });
  });

  it("rejects bad input and actions that are not in the edition's data", async () => {
    as("an");
    const base = {
      editionDate: D1,
      source: "kl" as const,
      what: "x",
      priority: "P2" as const,
    };
    expect(
      await assignOrgAction({
        ...base,
        sourceRef: "menekan:NOPE",
        pic: "narasi",
      }),
    ).toMatchObject({ ok: false });
    expect(
      await assignOrgAction({
        ...base,
        sourceRef: "menekan:ZZSG",
        pic: "narasi",
        support: "narasi",
      }),
    ).toMatchObject({ ok: false });
    expect(
      await assignOrgAction({
        ...base,
        sourceRef: "menekan:ZZSG",
        pic: "bukan-unit" as "narasi",
      }),
    ).toMatchObject({ ok: false });
    expect(
      await assignOrgAction({
        ...base,
        editionDate: "1999-01-01",
        source: "isu",
        sourceRef: "x",
        pic: "narasi",
      }),
    ).toMatchObject({ ok: false });
  });

  it("lets an Operator change status but not assign; history + audit per real change", async () => {
    as("op");
    await expect(
      assignOrgAction({
        editionDate: D1,
        source: "kl",
        sourceRef: "menekan:ZZSG",
        what: "x",
        priority: "P1",
        pic: "narasi",
      }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    const key = {
      editionDate: D1,
      source: "kl" as const,
      sourceRef: "perlu_diselaraskan:ZZKEM",
    };
    expect(await setOrgStatusAction({ ...key, status: "dikerjakan" })).toEqual({
      ok: true,
    });
    expect(await setOrgStatusAction({ ...key, status: "dikerjakan" })).toEqual({
      ok: true,
    }); // no-op
    expect(await setOrgStatusAction({ ...key, status: "selesai" })).toEqual({
      ok: true,
    });
    const [row] = await sql<
      { id: number; status: string; auto: boolean; picUnit: string }[]
    >`
      select id, status, auto, pic_unit from org_actions where edition_date = ${D1} and source = 'kl' and source_ref = ${key.sourceRef}`;
    expect(row).toMatchObject({
      status: "selesai",
      auto: true,
      picUnit: "integrasi",
    });
    const history = await sql<
      { fromStatus: string; toStatus: string; actorId: string }[]
    >`
      select from_status, to_status, actor_id from org_action_status_history where action_id = ${row.id} order by id`;
    expect(history.map((h) => `${h.fromStatus}>${h.toStatus}`)).toEqual([
      "baru>dikerjakan",
      "dikerjakan>selesai",
    ]);
    expect(history[0].actorId).toBe(ids.op);
    const [{ n }] = await sql<
      { n: number }[]
    >`select count(*)::int as n from audit_log where action = 'org.status' and target_id = ${String(row.id)}`;
    expect(n).toBe(2);
    expect(
      await setOrgStatusAction({
        ...key,
        sourceRef: "menekan:NOPE",
        status: "selesai",
      }),
    ).toMatchObject({ ok: false });
    const m = await orgMatrix(D2, sql);
    expect(m.items.find((i) => i.sourceRef === key.sourceRef)?.status).toBe(
      "selesai",
    );
  });

  it("keeps Viewer out of both actions and the audit chain intact", async () => {
    current.user = { ...current.user, id: randomUUID(), role: "viewer" };
    await expect(
      setOrgStatusAction({
        editionDate: D1,
        source: "laporan",
        sourceRef: "daily",
        status: "selesai",
      }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect((await verifyAuditChain(sql)).ok).toBe(true);
  });
});
