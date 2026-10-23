import "server-only";
import { sql, type TxSql } from "@/lib/db";
import { ROLES, can, type Role } from "@/lib/auth/capabilities";
import { safeLink, type NotificationFeed, type NotificationItem, type NotificationType } from "@/lib/notifications";

/* ---------- Reads (always scoped to the signed-in user) ---------- */

const LIMIT = 50;

export async function unreadCount(userId: string): Promise<number> {
  const [r] = await sql<{ n: number }[]>`
    select count(*)::int as n from notifications where user_id = ${userId} and read_at is null`;
  return r.n;
}

export async function listNotifications(
  userId: string,
  opts: { unreadOnly: boolean; type: NotificationType | null },
): Promise<NotificationFeed> {
  const [rows, unread] = await Promise.all([
    sql<
      (Omit<NotificationItem, "createdAt" | "readAt"> & {
        createdAt: Date;
        readAt: Date | null;
      })[]
    >`
      select id, type, title, body, context, link, created_at, read_at
      from notifications
      where user_id = ${userId}
        ${opts.unreadOnly ? sql`and read_at is null` : sql``}
        ${opts.type ? sql`and type = ${opts.type}` : sql``}
      order by created_at desc, id desc
      limit ${LIMIT}`,
    unreadCount(userId),
  ]);
  const items = rows.map((r) => ({
    ...r,
    link: safeLink(r.link),
    createdAt: r.createdAt.toISOString(),
    readAt: r.readAt?.toISOString() ?? null,
  }));
  return { items, unread };
}

/** Mark one of the user's own notifications read. Returns false when it isn't theirs. */
export async function markRead(userId: string, id: number): Promise<boolean> {
  const r = await sql`
    update notifications set read_at = coalesce(read_at, now()) where id = ${id} and user_id = ${userId}`;
  return r.count > 0;
}

/** "Tandai semua dibaca", scoped to the type filter in view. */
export async function markAllRead(userId: string, type: NotificationType | null): Promise<number> {
  const r = await sql`
    update notifications set read_at = now()
    where user_id = ${userId} and read_at is null ${type ? sql`and type = ${type}` : sql``}`;
  return r.count;
}

/* ---------- Producers (called inside the business transaction) ---------- */

interface Note {
  type: NotificationType;
  title: string;
  body: string;
  context: string;
  link: string;
}

async function insertFor(tx: TxSql, userIds: string[], n: Note) {
  if (userIds.length === 0) return;
  await tx`
    insert into notifications (user_id, type, title, body, context, link)
    select u.id, ${n.type}, ${n.title}, ${n.body}, ${n.context}, ${n.link}
    from users u where u.id = any(${userIds}::uuid[]) and u.active`;
}

const clip = (s: string, n = 280) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Tiers with setujui_terbitkan_laporan (lib/auth/capabilities.ts): the only ones asked to review. */
const APPROVER_ROLES: Role[] = ROLES.filter((role) => can({ role }, "setujui_terbitkan_laporan"));

/** Brief workflow: "submitted" → every other active user who may approve; "approved"/"returned" → its authors. */
export async function notifyBrief(
  tx: TxSql,
  briefId: string,
  actor: { id: string; name: string; email: string },
  event: "submitted" | "approved" | "returned",
  comment?: string,
) {
  const [b] = await tx<{ title: string; authorIds: string[] }[]>`
    select b.title,
           array_remove(array(select author_id from brief_versions where brief_id = b.id
                              union select b.created_by union select b.submitted_by), null) as author_ids
    from briefs b where b.id = ${briefId}`;
  if (!b) return;
  const who = actor.name || actor.email;
  const link = `/laporan/${briefId}`;
  const base = { type: "laporan" as const, context: b.title, link };
  if (event === "submitted") {
    // Its own writers never approve it (4-eyes), so they aren't asked to.
    const others = await tx<{ id: string }[]>`
      select id from users
      where active and role = any(${APPROVER_ROLES}) and id <> all(${[...b.authorIds, actor.id]}::uuid[])`;
    await insertFor(
      tx,
      others.map((u) => u.id),
      {
        ...base,
        title: "Brief menunggu persetujuan",
        body: `${who} mengajukan "${b.title}" untuk ditinjau.`,
      },
    );
    return;
  }
  const authors = b.authorIds.filter((id) => id !== actor.id);
  await insertFor(
    tx,
    authors,
    event === "approved"
      ? {
          ...base,
          title: "Brief Anda terbit",
          body: `${who} menyetujui dan menerbitkan "${b.title}".`,
        }
      : {
          ...base,
          title: "Brief dikembalikan untuk revisi",
          body: clip(`${who}: ${comment ?? ""}`),
        },
  );
}

const ACCOUNT: Record<"created" | "mfa_reset" | "password_reset", { title: string; body: string }> = {
  created: {
    title: "Akun Anda dibuat",
    body: "Admin membuat akun ini dengan kata sandi sementara. Ganti kata sandi dan daftarkan MFA.",
  },
  mfa_reset: {
    title: "MFA Anda diatur ulang",
    body: "Admin mengatur ulang MFA akun ini. Daftarkan aplikasi autentikator lagi saat masuk.",
  },
  password_reset: {
    title: "Kata sandi sementara dibuat",
    body: "Admin membuat kata sandi sementara untuk akun ini. Ganti dalam 72 jam.",
  },
};

/** Account events an admin causes for a user. */
export async function notifyAccount(tx: TxSql, userId: string, event: keyof typeof ACCOUNT) {
  await insertFor(tx, [userId], {
    type: "akun",
    context: "Akun",
    link: "/profil",
    ...ACCOUNT[event],
  });
}
