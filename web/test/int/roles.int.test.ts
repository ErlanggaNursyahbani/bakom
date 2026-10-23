import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { requireEnv } from "../../scripts/env";
import type { Capability, Role } from "@/lib/auth/capabilities";

// Server actions use the app pool (DATABASE_URL): point it at bakom_test before importing them.
process.env.DATABASE_URL = requireEnv("TEST_DATABASE_URL");

const current = { user: { id: "", email: "", name: "", role: "viewer" as Role, mfaEnabled: true, active: true, mustChangePassword: false } };
vi.mock("@/lib/auth", async () => {
  const { can } = await import("@/lib/auth/capabilities");
  return {
    requireUser: async () => current.user,
    requireCapability: async (cap: Capability) => {
      if (!can(current.user, cap)) throw new Error("NEXT_NOT_FOUND");
      return current.user;
    },
    getSession: async () => null,
  };
});
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const { updateUserAction, createUserAction, saveFourEyesAction } = await import("@/lib/admin/actions");
const { createDraftFromEditionAction, submitBriefAction, approveBriefAction } = await import("@/lib/reports/actions");
const { sql } = await import("@/lib/db");
const { verifyAuditChain } = await import("@/lib/audit-core");

const tag = randomUUID().slice(0, 8);
const ids: Record<"sa" | "sa2" | "ad" | "an" | "op", string> = { sa: "", sa2: "", ad: "", an: "", op: "" };
let brief = "";
let parkedSupers: string[] = [];

const as = (key: keyof typeof ids) => {
  const role = { sa: "super_admin", sa2: "super_admin", ad: "admin", an: "analyst", op: "operator" }[key] as Role;
  current.user = { ...current.user, id: ids[key], role, email: `${key}-${tag}@bakom.test` };
};
const asViewer = () => (current.user = { ...current.user, id: randomUUID(), role: "viewer" });
const form = (f: Record<string, string>) => {
  const d = new FormData();
  for (const [k, v] of Object.entries(f)) d.set(k, v);
  return d;
};
const roleOf = async (id: string) => (await sql<{ role: Role }[]>`select role from users where id = ${id}`)[0].role;

beforeAll(async () => {
  // Only this suite's Super Admins are active while it runs (the 1..2 limit counts all of them).
  parkedSupers = (await sql<{ id: string }[]>`update users set active = false where role = 'super_admin' and active returning id`).map((r) => r.id);
  const roles = { sa: "super_admin", sa2: "super_admin", ad: "admin", an: "analyst", op: "operator" } as const;
  for (const [k, role] of Object.entries(roles) as [keyof typeof ids, Role][]) {
    const [u] = await sql<{ id: string }[]>`
      insert into users (email, name, role, password_hash) values (${`${k}-${tag}@bakom.test`}, ${`Uji ${k}`}, ${role}, 'x') returning id`;
    ids[k] = u.id;
  }
  const [b] = await sql<{ id: string }[]>`insert into briefs (kind, title, created_by) values ('daily', ${`Uji peran ${tag}`}, ${ids.op}) returning id`;
  brief = b.id;
  await sql`insert into brief_versions (brief_id, version, content, author_id)
            values (${brief}, 1, ${sql.json({ sections: [{ key: "a", heading: "A", body_md: "isi" }] })}, ${ids.op})`;
});

afterAll(async () => {
  await sql`delete from briefs where id = ${brief}`;
  await sql`update users set active = false where email like ${`%-${tag}@bakom.test`}`;
  if (parkedSupers.length) await sql`update users set active = true where id = any(${parkedSupers})`;
  await sql.end();
});

describe("migration 018_roles (bakom_test)", () => {
  it("allows only the five roles and defaults to viewer", async () => {
    await expect(sql`insert into users (email, name, role, password_hash) values (${`old-${tag}@bakom.test`}, 'x', 'user', 'x')`).rejects.toThrow(
      /users_role_check/,
    );
    const [u] = await sql<{ id: string; role: string }[]>`
      insert into users (email, name, password_hash) values (${`default-${tag}@bakom.test`}, 'x', 'x') returning id, role`;
    expect(u.role).toBe("viewer");
    const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from users where role not in ('super_admin','admin','analyst','operator','viewer')`;
    expect(n).toBe(0);
  });

  it("audited every migrated role in the hash chain, which still verifies", async () => {
    const rows = await sql<{ meta: { from: string; to: string } }[]>`
      select meta from audit_log where action = 'user.role_change' and meta->>'via' = 'migrasi 018_roles'`;
    for (const { meta } of rows) {
      expect(meta.from === "admin" ? ["super_admin", "admin"] : ["viewer"]).toContain(meta.to);
    }
    expect((await verifyAuditChain(sql)).ok).toBe(true);
  });

  it("sends admins-only (pipeline failure) notifications to Super Admin and Admin", async () => {
    const key = `roles:${tag}`;
    await sql`select notify_users('sistem', 'Uji', null, null, '/admin/kesehatan', '{}'::jsonb, ${key}, true)`;
    const got = (await sql<{ userId: string }[]>`select user_id from notifications where dedupe_key = ${key}`).map((r) => r.userId);
    await sql`delete from notifications where dedupe_key = ${key}`;
    expect(got).toEqual(expect.arrayContaining([ids.sa, ids.sa2, ids.ad]));
    expect(got).not.toContain(ids.an);
    expect(got).not.toContain(ids.op);
  });

  it("adds sessions.remember, off by default", async () => {
    const [col] = await sql<{ columnDefault: string }[]>`
      select column_default from information_schema.columns where table_name = 'sessions' and column_name = 'remember'`;
    expect(col.columnDefault).toBe("false");
  });
});

describe("role changes (bakom_test)", () => {
  it("Admin cannot demote a Super Admin or promote to Admin, but manages lower tiers", async () => {
    as("ad");
    expect(await updateUserAction({}, form({ userId: ids.sa, op: "role", role: "viewer" }))).toMatchObject({ error: expect.stringMatching(/Super Admin/) });
    expect(await updateUserAction({}, form({ userId: ids.sa, op: "reset_password" }))).toMatchObject({ error: expect.stringMatching(/Super Admin/) });
    expect(await updateUserAction({}, form({ userId: ids.an, op: "role", role: "admin" }))).toMatchObject({ error: expect.stringMatching(/Admin/) });
    expect(await roleOf(ids.sa)).toBe("super_admin");

    expect(await updateUserAction({}, form({ userId: ids.an, op: "role", role: "operator" }))).toMatchObject({ ok: true });
    expect(await roleOf(ids.an)).toBe("operator");
    const [entry] = await sql<{ meta: { from: string; to: string } }[]>`
      select meta from audit_log where action = 'user.role_change' and target_id = ${ids.an} order by id desc limit 1`;
    expect(entry.meta).toMatchObject({ from: "analyst", to: "operator" });
    await sql`update users set role = 'analyst' where id = ${ids.an}`;
  });

  it("keeps 1..2 active Super Admins", async () => {
    as("sa");
    // Two active already: a third is refused, on create and on promotion.
    expect(await updateUserAction({}, form({ userId: ids.an, op: "role", role: "super_admin" }))).toMatchObject({ error: expect.stringMatching(/maksimal 2/) });
    expect(await createUserAction({}, form({ email: `third-${tag}@bakom.test`, name: "Ketiga", role: "super_admin" }))).toMatchObject({
      error: expect.stringMatching(/maksimal 2/),
    });
    expect(await updateUserAction({}, form({ userId: ids.sa, op: "role", role: "admin" }))).toMatchObject({ error: expect.stringMatching(/sendiri/) });
    // Demoting the other one leaves the actor as the last Super Admin; that is allowed.
    expect(await updateUserAction({}, form({ userId: ids.sa2, op: "role", role: "admin" }))).toMatchObject({ ok: true });
    expect(await roleOf(ids.sa2)).toBe("admin");
    // The demoted account (now Admin) cannot touch the remaining Super Admin.
    as("ad");
    current.user = { ...current.user, id: ids.sa2 };
    expect(await updateUserAction({}, form({ userId: ids.sa, op: "deactivate" }))).toMatchObject({ error: expect.stringMatching(/Super Admin/) });
  });

  it("rejects user management and settings below the tier", async () => {
    as("an");
    await expect(updateUserAction({}, form({ userId: ids.op, op: "role", role: "viewer" }))).rejects.toThrow(/NEXT_NOT_FOUND/);
    as("ad");
    await expect(saveFourEyesAction({}, form({ enabled: "on", version: "0" }))).rejects.toThrow(/NEXT_NOT_FOUND/);
  });
});

describe("guarded report actions (bakom_test)", () => {
  it("Viewer cannot create a draft", async () => {
    asViewer();
    await expect(createDraftFromEditionAction(form({ d: "2026-10-20" }))).rejects.toThrow(/NEXT_NOT_FOUND/);
  });

  it("Operator drafts but cannot submit; Analyst submits but cannot approve; Admin approves", async () => {
    as("op");
    expect(await submitBriefAction(brief)).toMatchObject({ ok: false, error: expect.stringMatching(/Peran Anda/) });
    as("an");
    expect(await submitBriefAction(brief)).toMatchObject({ ok: true });
    // "Menunggu persetujuan" goes to the approving tiers only.
    const asked = await sql<{ role: Role }[]>`
      select u.role from notifications n join users u on u.id = n.user_id
      where n.link = ${`/laporan/${brief}`} and n.title = 'Brief menunggu persetujuan'`;
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((a) => a.role === "super_admin" || a.role === "admin")).toBe(true);
    expect(await approveBriefAction(brief, "")).toMatchObject({ ok: false, error: expect.stringMatching(/Admin/) });
    as("ad");
    current.user = { ...current.user, id: ids.ad };
    expect(await approveBriefAction(brief, "oke")).toMatchObject({ ok: true });
  });
});
