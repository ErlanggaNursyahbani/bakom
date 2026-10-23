import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { requireEnv } from "../../scripts/env";

// The query module uses the app pool (DATABASE_URL): point it at bakom_test before importing it.
process.env.DATABASE_URL = requireEnv("TEST_DATABASE_URL");
const q = await import("@/lib/queries/notifications");
const { sql } = await import("@/lib/db");

const tag = randomUUID().slice(0, 8);
const issue = `zz-notif-${tag}`;
const flow = `test-notif-${tag}`;
let adminId = "";
let userId = "";
let dates: { today: string; yesterday: string; old: string; oldPrev: string };
const createdEditions: string[] = [];

const rowsFor = (uid: string, like: string) =>
  sql<{ title: string; body: string; link: string }[]>`
    select title, body, link from notifications where user_id = ${uid} and dedupe_key like ${like} order by id`;

beforeAll(async () => {
  [dates] = await sql<(typeof dates)[]>`
    select d::text as today, (d - 1)::text as yesterday, (d - 5)::text as old, (d - 6)::text as old_prev
    from (select (now() at time zone 'Asia/Jakarta')::date as d) x`;
  for (const date of Object.values(dates)) {
    const r = await sql`insert into editions (date) values (${date}) on conflict do nothing returning date`;
    if (r.length) createdEditions.push(date);
  }
  await sql`insert into issues (key, name, short_name, kind) values (${issue}, 'Isu Uji Notifikasi', 'Uji Notif', 'issue')`;
  [{ id: adminId }] = await sql<{ id: string }[]>`
    insert into users (email, name, role, password_hash) values (${`notif-admin-${tag}@bakom.test`}, 'Admin Uji', 'admin', 'x') returning id`;
  [{ id: userId }] = await sql<{ id: string }[]>`
    insert into users (email, name, role, password_hash) values (${`notif-user-${tag}@bakom.test`}, 'Pengguna Uji', 'viewer', 'x') returning id`;
});

afterAll(async () => {
  await sql`delete from notifications where dedupe_key like ${`%${tag}%`}`;
  await sql`delete from issues where key = ${issue}`; // cascades its snapshots
  await sql`delete from pipeline_runs where flow = ${flow}`;
  await sql`delete from users where id in (${adminId}, ${userId})`;
  if (createdEditions.length) await sql`delete from editions where date = any(${createdEditions}::date[])`;
  await sql.end();
});

const snap = (date: string, vm: number, tier: string, level: string | null = null) =>
  sql`insert into issue_snapshots (edition_date, issue_key, vm, tier, level, kontra_pct) values (${date}, ${issue}, ${vm}, ${tier}, ${level}, 61.5)`;

describe("issue alerts trigger", () => {
  it("notifies every active user once when an issue newly reaches tier red", async () => {
    await snap(dates.yesterday, 60, "gold");
    expect(await rowsFor(userId, `isu:${issue}:%`)).toHaveLength(0);

    await snap(dates.today, 75.4, "red", "siaga");
    const rows = await rowsFor(userId, `isu:${issue}:${dates.today}:%`);
    expect(rows.map((r) => r.title)).toEqual(["Uji Notif naik ke tier Tinggi", "Uji Notif naik ke level Siaga"]);
    expect(rows[0].body).toBe("VM 75,4 (+15,4 dari edisi sebelumnya) · kontra 61,5%.");
    expect(rows[0].link).toBe(`/isu/${issue}?d=${dates.today}`);
    expect(await rowsFor(adminId, `isu:${issue}:${dates.today}:%`)).toHaveLength(2);

    // The pipeline re-scores a day by delete + insert: no second notification.
    await sql`delete from issue_snapshots where edition_date = ${dates.today} and issue_key = ${issue}`;
    await snap(dates.today, 76, "red", "siaga");
    expect(await rowsFor(userId, `isu:${issue}:${dates.today}:%`)).toHaveLength(2);
  });

  it("does not fire when the issue was already red", async () => {
    await sql`update issue_snapshots set tier = 'red' where edition_date = ${dates.yesterday} and issue_key = ${issue}`;
    await sql`delete from notifications where dedupe_key = ${`isu:${issue}:${dates.today}:tier`}`;
    await sql`delete from issue_snapshots where edition_date = ${dates.today} and issue_key = ${issue}`;
    await snap(dates.today, 76, "red");
    expect(await rowsFor(userId, `isu:${issue}:${dates.today}:tier`)).toHaveLength(0);
  });

  it("skips editions older than two days (backfills)", async () => {
    await snap(dates.oldPrev, 50, "grey");
    await snap(dates.old, 90, "red", "krisis");
    expect(await rowsFor(userId, `isu:${issue}:${dates.old}:%`)).toHaveLength(0);
  });
});

describe("system alerts trigger", () => {
  it("notifies admins only, once per flow per hour", async () => {
    const [{ id }] = await sql<{ id: number }[]>`insert into pipeline_runs (flow, status) values (${flow}, 'running') returning id`;
    await sql`update pipeline_runs set status = 'failed', error = 'koneksi terputus' where id = ${id}`;
    await sql`insert into pipeline_runs (flow, status, error) values (${flow}, 'failed', 'lagi')`;
    const admin = await rowsFor(adminId, `sistem:${flow}:%`);
    expect(admin).toEqual([{ title: `Pipeline ${flow} gagal`, body: "koneksi terputus", link: "/admin/kesehatan" }]);
    expect(await rowsFor(userId, `sistem:${flow}:%`)).toHaveLength(0);
  });
});

describe("notification queries", () => {
  it("only ever reads and marks the user's own rows", async () => {
    await sql`insert into notifications (user_id, type, title, dedupe_key) values
      (${userId}, 'laporan', 'L', ${`q:${tag}:1`}), (${userId}, 'akun', 'A', ${`q:${tag}:2`}), (${adminId}, 'laporan', 'X', ${`q:${tag}:3`})`;
    const mine = await q.listNotifications(userId, { unreadOnly: true, type: "laporan" });
    expect(mine.items.map((n) => n.title)).toEqual(["L"]);
    const before = await q.unreadCount(userId);
    expect(mine.unread).toBe(before);

    const [other] = await sql<{ id: number }[]>`select id from notifications where dedupe_key = ${`q:${tag}:3`}`;
    expect(await q.markRead(userId, other.id)).toBe(false);
    expect(await q.markRead(userId, mine.items[0].id)).toBe(true);

    // Mark-all is scoped to the type filter.
    expect(await q.markAllRead(userId, "akun")).toBe(1);
    expect(await q.unreadCount(userId)).toBe(before - 2);
    expect((await q.listNotifications(adminId, { unreadOnly: true, type: "laporan" })).items.map((n) => n.title)).toContain("X");
  });
});

describe("brief workflow producers", () => {
  it("asks other active users to review and tells the authors the decision", async () => {
    const [{ id: briefId }] = await sql<{ id: string }[]>`
      insert into briefs (edition_date, kind, title, created_by) values (${dates.today}, 'topic', ${`Brief uji ${tag}`}, ${userId}) returning id`;
    await sql`insert into brief_versions (brief_id, version, content, author_id) values (${briefId}, 1, '{}', ${userId})`;
    const author = { id: userId, name: "Pengguna Uji", email: "" };
    const approver = { id: adminId, name: "Admin Uji", email: "" };
    await sql.begin((tx) => q.notifyBrief(tx, briefId, author, "submitted"));
    await sql.begin((tx) => q.notifyBrief(tx, briefId, approver, "returned", "Perbaiki angka VM."));
    const rows = await sql<{ userId: string; title: string; body: string; link: string }[]>`
      select user_id, title, body, link from notifications where context = ${`Brief uji ${tag}`} order by id`;
    const forAdmin = rows.filter((r) => r.userId === adminId);
    const forAuthor = rows.filter((r) => r.userId === userId);
    expect(forAdmin.map((r) => r.title)).toEqual(["Brief menunggu persetujuan"]);
    expect(forAuthor).toEqual([
      { userId, title: "Brief dikembalikan untuk revisi", body: "Admin Uji: Perbaiki angka VM.", link: `/laporan/${briefId}` },
    ]);
    await sql`delete from notifications where context = ${`Brief uji ${tag}`}`;
    await sql`delete from briefs where id = ${briefId}`;
  });
});
