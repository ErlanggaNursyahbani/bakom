"use server";

// Every export is a public server action: each one calls requireUser() and validates its input.

import { redirect } from "next/navigation";
import { z } from "zod";
import { sql, type TxSql } from "@/lib/db";
import { getSession, requireUser } from "@/lib/auth";
import { decryptSecret } from "@/lib/auth/crypto";
import { recordLoginAttempt } from "@/lib/auth/rate-limit";
import { verifyTotp } from "@/lib/auth/totp";
import { requestIp, writeAudit } from "@/lib/audit";
import { getSetting } from "@/lib/settings";
import { resolveEditionDate } from "@/lib/edition";
import { getEditionDraftData, toSections, type StoredSection } from "@/lib/queries/reports";
import { draftDailyBrief } from "./drafter";
import { setStepUpCookie } from "./fresh-auth";
import { dailyDraftTitle } from "./template";
import { stepUpNext } from "./tokens";
import { can, type BriefStatus, type WorkflowAction } from "./workflow";

export type ActionResult = { ok: true; version?: number; unchanged?: boolean } | { ok: false; error: string; conflict?: boolean };

const uuid = z.string().uuid();

const sectionSchema = z.object({
  key: z.string().regex(/^[a-z0-9-]{1,64}$/),
  heading: z.string().trim().max(300),
  body_md: z.string().max(50_000),
});

const saveSchema = z.object({
  briefId: uuid,
  baseVersion: z.number().int().positive(),
  sections: z
    .array(sectionSchema)
    .min(1)
    .max(60)
    .refine((s) => new Set(s.map((x) => x.key)).size === s.length, "Kunci bagian harus unik"),
  changeNote: z.string().trim().max(200).optional(),
  autosave: z.boolean(),
});

class ActionError extends Error {
  constructor(
    message: string,
    readonly conflict = false,
  ) {
    super(message);
  }
}

function fail(err: unknown): ActionResult {
  if (err instanceof ActionError) return { ok: false, error: err.message, conflict: err.conflict };
  console.error("[reports] action failed", err);
  return { ok: false, error: "Terjadi kesalahan di server. Coba lagi." };
}

interface Locked {
  status: BriefStatus;
  currentVersion: number;
  lastEditorId: string | null;
}

/** Lock the brief row and check the workflow rule for `action`. */
async function lockBrief(tx: TxSql, briefId: string, action: WorkflowAction, userId: string): Promise<Locked> {
  const [b] = await tx<Locked[]>`
    select b.status, b.current_version, v.author_id as last_editor_id
    from briefs b left join brief_versions v on v.brief_id = b.id and v.version = b.current_version
    where b.id = ${briefId}
    for update of b`;
  if (!b) throw new ActionError("Brief tidak ditemukan.");
  const fourEyes = action === "approve" ? (await getSetting("four_eyes")).enabled : false;
  const check = can(action, { ...b, fourEyes }, userId);
  if (!check.ok) throw new ActionError(check.reason);
  return b;
}

/** Save the editor content as a new version (manual save or autosave). */
export async function saveBriefAction(input: z.input<typeof saveSchema>): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Isi tidak valid." };
  const { briefId, baseVersion, sections, changeNote, autosave } = parsed.data;
  try {
    const result = await sql.begin(async (tx) => {
      const b = await lockBrief(tx, briefId, "edit", user.id);
      if (b.currentVersion !== baseVersion) {
        throw new ActionError("Brief sudah diubah pengguna lain. Muat ulang untuk melihat versi terbaru.", true);
      }
      const [prev] = await tx<{ content: { sections?: unknown } }[]>`
        select content from brief_versions where brief_id = ${briefId} and version = ${b.currentVersion}`;
      const prevSections = toSections(prev?.content?.sections);
      const pages = new Map(prevSections.map((s) => [s.key, s.source_pages]));
      const next: StoredSection[] = sections.map((s) => {
        const sp = pages.get(s.key);
        return sp ? { ...s, source_pages: sp } : s;
      });
      if (JSON.stringify(next) === JSON.stringify(prevSections)) return { version: b.currentVersion, unchanged: true };
      const version = b.currentVersion + 1;
      const note = changeNote || (autosave ? "Simpan otomatis" : "Disimpan");
      await tx`
        insert into brief_versions (brief_id, version, content, author_id, change_note)
        values (${briefId}, ${version}, ${tx.json({ sections: next } as never)}, ${user.id}, ${note})`;
      await tx`update briefs set current_version = ${version}, updated_at = now() where id = ${briefId}`;
      return { version, unchanged: false };
    });
    if (!result.unchanged) {
      await writeAudit({
        actorId: user.id,
        action: "brief.edit",
        targetType: "brief",
        targetId: briefId,
        meta: { version: result.version, autosave },
      });
    }
    return { ok: true, ...result };
  } catch (err) {
    return fail(err);
  }
}

export async function submitBriefAction(briefId: string): Promise<ActionResult> {
  const user = await requireUser();
  if (!uuid.safeParse(briefId).success) return { ok: false, error: "Brief tidak valid." };
  try {
    const version = await sql.begin(async (tx) => {
      const b = await lockBrief(tx, briefId, "submit", user.id);
      await tx`update briefs set status = 'in_review', submitted_by = ${user.id}, submitted_at = now(), updated_at = now()
               where id = ${briefId}`;
      await tx`insert into brief_approvals ${tx({ briefId, version: b.currentVersion, actorId: user.id, decision: "submit" })}`;
      return b.currentVersion;
    });
    await writeAudit({ actorId: user.id, action: "brief.submit", targetType: "brief", targetId: briefId, meta: { version } });
    return { ok: true, version };
  } catch (err) {
    return fail(err);
  }
}

const commentSchema = z.string().trim().max(1000);

/** Approve and publish in one step: the brief becomes read-only at its current version. */
export async function approveBriefAction(briefId: string, comment: string): Promise<ActionResult> {
  const user = await requireUser();
  const c = commentSchema.safeParse(comment);
  if (!uuid.safeParse(briefId).success || !c.success) return { ok: false, error: "Input tidak valid." };
  try {
    const version = await sql.begin(async (tx) => {
      const b = await lockBrief(tx, briefId, "approve", user.id);
      const v = b.currentVersion;
      await tx`insert into brief_approvals ${tx({ briefId, version: v, actorId: user.id, decision: "approve", comment: c.data || null })}`;
      await tx`insert into brief_approvals ${tx({ briefId, version: v, actorId: user.id, decision: "publish" })}`;
      await tx`update briefs set status = 'published', approved_by = ${user.id}, approved_at = now(),
                 published_at = now(), published_version = ${v}, updated_at = now()
               where id = ${briefId}`;
      return v;
    });
    const meta = { version };
    await writeAudit({ actorId: user.id, action: "brief.approve", targetType: "brief", targetId: briefId, meta });
    await writeAudit({ actorId: user.id, action: "brief.publish", targetType: "brief", targetId: briefId, meta });
    return { ok: true, version };
  } catch (err) {
    return fail(err);
  }
}

/** Send an in-review brief back to draft with a required comment. */
export async function requestChangesAction(briefId: string, comment: string): Promise<ActionResult> {
  const user = await requireUser();
  const c = commentSchema.min(3, "Tulis alasan perubahan (minimal 3 karakter).").safeParse(comment);
  if (!uuid.safeParse(briefId).success) return { ok: false, error: "Brief tidak valid." };
  if (!c.success) return { ok: false, error: c.error.issues[0]?.message ?? "Komentar tidak valid." };
  try {
    const version = await sql.begin(async (tx) => {
      const b = await lockBrief(tx, briefId, "request_changes", user.id);
      await tx`insert into brief_approvals ${tx({ briefId, version: b.currentVersion, actorId: user.id, decision: "request_changes", comment: c.data })}`;
      await tx`update briefs set status = 'draft', updated_at = now() where id = ${briefId}`;
      return b.currentVersion;
    });
    await writeAudit({
      actorId: user.id,
      action: "brief.reject",
      targetType: "brief",
      targetId: briefId,
      meta: { version, decision: "request_changes" },
    });
    return { ok: true, version };
  } catch (err) {
    return fail(err);
  }
}

/** "Buat draft dari edisi": template (or LLM hook) daily brief for the chosen edition. */
export async function createDraftFromEditionAction(form: FormData): Promise<void> {
  const user = await requireUser();
  const date = await resolveEditionDate(String(form.get("d") ?? ""));
  if (!date) redirect("/laporan?galat=edisi");
  const data = await getEditionDraftData(date);
  if (!data) redirect("/laporan?galat=edisi");
  const { sections, source } = await draftDailyBrief(data);
  const base = dailyDraftTitle(date);

  const id = await sql.begin(async (tx) => {
    const taken = await tx<{ title: string }[]>`
      select title from briefs where edition_date = ${date} and kind = 'daily' and title like ${`${base}%`}`;
    const titles = new Set(taken.map((t) => t.title));
    let title = base;
    for (let n = 2; titles.has(title); n++) title = `${base} (${n})`;
    const [b] = await tx<{ id: string }[]>`
      insert into briefs (edition_date, kind, title, created_by, as_of, provenance)
      values (${date}, 'daily', ${title}, ${user.id}, ${data.asOf}, ${tx.json({ generator: source, edition: date })})
      returning id`;
    await tx`
      insert into brief_versions (brief_id, version, content, author_id, change_note)
      values (${b.id}, 1, ${tx.json({ sections } as never)}, ${user.id},
              ${source === "llm" ? "Draf awal dari LLM drafter" : "Draf awal dari templat edisi"})`;
    return b.id;
  });
  await writeAudit({ actorId: user.id, action: "brief.create", targetType: "brief", targetId: id, meta: { edition: date, source } });
  redirect(`/laporan/${id}`);
}

export interface StepUpState {
  error?: string;
  next?: string;
}

const MAX_STEP_UP_FAILS = 5;

/** Re-enter the TOTP code to unlock downloads for 10 minutes (same budget/replay rules as login MFA). */
export async function stepUpAction(_prev: StepUpState, form: FormData): Promise<StepUpState> {
  const user = await requireUser();
  const session = await getSession();
  if (!session) redirect("/login");
  const next = stepUpNext(form.get("next"));
  const code = String(form.get("code") ?? "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(code)) return { error: "Kode harus 6 digit." };
  const ip = await requestIp();
  const key = `mfa:${user.id}`;

  const [{ fails }] = await sql<{ fails: number }[]>`
    select count(*)::int as fails from login_attempts
    where key = ${key} and not success and ts > now() - interval '15 minutes'`;
  if (fails >= MAX_STEP_UP_FAILS) return { error: "Terlalu banyak kode salah. Coba lagi dalam 15 menit." };

  const [u] = await sql<{ totpSecret: string | null; totpLastStep: number | null }[]>`
    select totp_secret, totp_last_step from users where id = ${user.id}`;
  const result = u?.totpSecret ? await verifyTotp(decryptSecret(u.totpSecret), code, u.totpLastStep) : { ok: false as const };
  if (!result.ok) {
    await recordLoginAttempt([key], false);
    await writeAudit({ actorId: user.id, action: "auth.step_up_failed", ip });
    return { error: "Kode tidak valid atau sudah dipakai. Coba kode berikutnya." };
  }
  await recordLoginAttempt([key], true);
  await sql`update users set totp_last_step = ${result.step}, updated_at = now() where id = ${user.id}`;
  await setStepUpCookie(session);
  await writeAudit({ actorId: user.id, action: "auth.step_up", ip, meta: { next } });
  return { next };
}
