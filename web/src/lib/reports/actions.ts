"use server";

// Every export is a public server action: each one calls requireUser()/requireCapability() and validates its input.
// Workflow steps check the tier capability inside lockBrief (workflow.can).

import { redirect } from "next/navigation";
import { z } from "zod";
import { sql, type TxSql } from "@/lib/db";
import { getSession, requireCapability, requireUser } from "@/lib/auth";
import { checkMfaCode } from "@/lib/auth/mfa";
import { requestIp, writeAudit } from "@/lib/audit";
import { getSetting } from "@/lib/settings";
import { notifyBrief } from "@/lib/queries/notifications";
import { getEditionDraftData, getPeriodDraftData, toSections, type StoredSection } from "@/lib/queries/reports";
import { getFlashData, getKeywordData, getKlData, getPresidenDraftData, getProgramData, listAllIssues } from "@/lib/queries/quick-reports";
import { resolvePageRange } from "@/lib/queries/range";
import { listEditions, resolveEditionDate } from "@/lib/edition";
import { fmtDate } from "@/lib/format";
import { buildPeriodDraft, periodTitle } from "./period";
import { draftDailyBrief } from "./drafter";
import { setStepUpCookie } from "./fresh-auth";
import { buildFlashDraft, buildKeywordDraft, buildKlDraft, buildPresidenDraft, buildProgramDraft, flashTitle, keywordTitle, QUICK_REPORTS, quickTitle } from "./quick";
import { dailyDraftTitle, type BriefSection } from "./template";
import { stepUpNext } from "./tokens";
import { parseTopicRequest, pickEdition, TOPIC_MAX, TOPIC_MIN } from "./topic";
import { can, canView, type BriefKind, type BriefStatus, type WorkflowAction } from "./workflow";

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
  contributorIds: string[];
  participantIds: string[];
}

type Actor = Awaited<ReturnType<typeof requireUser>>;

/** Lock the brief row, check the viewer may see it, and check the workflow rule for `action`. */
async function lockBrief(tx: TxSql, briefId: string, action: WorkflowAction, user: Actor): Promise<Locked> {
  const [b] = await tx<Locked[]>`
    select b.status, b.current_version,
           array_remove(array(select distinct author_id from brief_versions where brief_id = b.id) || b.submitted_by, null)
             as contributor_ids,
           array_remove(array(select author_id from brief_versions where brief_id = b.id
                              union select actor_id from brief_approvals where brief_id = b.id
                              union select b.created_by), null) as participant_ids
    from briefs b
    where b.id = ${briefId}
    for update of b`;
  if (!b || !canView(b, user)) throw new ActionError("Brief tidak ditemukan.");
  const fourEyes = action === "approve" ? (await getSetting("four_eyes")).enabled : false;
  const check = can(action, { ...b, fourEyes }, user);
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
      const b = await lockBrief(tx, briefId, "edit", user);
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
      await writeAudit({ actorId: user.id, action: "brief.edit", targetType: "brief", targetId: briefId, meta: { version, autosave } }, tx);
      return { version, unchanged: false };
    });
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
      const b = await lockBrief(tx, briefId, "submit", user);
      await tx`update briefs set status = 'in_review', submitted_by = ${user.id}, submitted_at = now(), updated_at = now()
               where id = ${briefId}`;
      await tx`insert into brief_approvals ${tx({ briefId, version: b.currentVersion, actorId: user.id, decision: "submit" })}`;
      await notifyBrief(tx, briefId, user, "submitted");
      await writeAudit({ actorId: user.id, action: "brief.submit", targetType: "brief", targetId: briefId, meta: { version: b.currentVersion } }, tx);
      return b.currentVersion;
    });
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
      const b = await lockBrief(tx, briefId, "approve", user);
      const v = b.currentVersion;
      await tx`insert into brief_approvals ${tx({ briefId, version: v, actorId: user.id, decision: "approve", comment: c.data || null })}`;
      await tx`insert into brief_approvals ${tx({ briefId, version: v, actorId: user.id, decision: "publish" })}`;
      await tx`update briefs set status = 'published', approved_by = ${user.id}, approved_at = now(),
                 published_at = now(), published_version = ${v}, updated_at = now()
               where id = ${briefId}`;
      await notifyBrief(tx, briefId, user, "approved");
      const meta = { version: v };
      await writeAudit({ actorId: user.id, action: "brief.approve", targetType: "brief", targetId: briefId, meta }, tx);
      await writeAudit({ actorId: user.id, action: "brief.publish", targetType: "brief", targetId: briefId, meta }, tx);
      return v;
    });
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
      const b = await lockBrief(tx, briefId, "request_changes", user);
      await tx`insert into brief_approvals ${tx({ briefId, version: b.currentVersion, actorId: user.id, decision: "request_changes", comment: c.data })}`;
      await tx`update briefs set status = 'draft', updated_at = now() where id = ${briefId}`;
      await notifyBrief(tx, briefId, user, "returned", c.data);
      await writeAudit(
        { actorId: user.id, action: "brief.reject", targetType: "brief", targetId: briefId, meta: { version: b.currentVersion, decision: "request_changes" } },
        tx,
      );
      return b.currentVersion;
    });
    return { ok: true, version };
  } catch (err) {
    return fail(err);
  }
}

interface NewDraft {
  date: string;
  kind: BriefKind;
  title: string;
  asOf: Date | null;
  sections: BriefSection[];
  provenance: Record<string, unknown>;
  changeNote: string;
}

/** Insert a brief with its first version and audit it, in one transaction; returns the new id. */
async function insertDraft(user: Actor, d: NewDraft): Promise<string> {
  return sql.begin(async (tx) => {
    const title = await freeTitle(tx, d.date, d.kind, d.title);
    const [b] = await tx<{ id: string }[]>`
      insert into briefs (edition_date, kind, title, created_by, as_of, provenance)
      values (${d.date}, ${d.kind}, ${title}, ${user.id}, ${d.asOf}, ${tx.json(d.provenance as never)})
      returning id`;
    await tx`
      insert into brief_versions (brief_id, version, content, author_id, change_note)
      values (${b.id}, 1, ${tx.json({ sections: d.sections } as never)}, ${user.id}, ${d.changeNote})`;
    await writeAudit({ actorId: user.id, action: "brief.create", targetType: "brief", targetId: b.id, meta: { ...d.provenance, kind: d.kind } }, tx);
    return b.id;
  });
}

async function dailyDraft(date: string): Promise<NewDraft | null> {
  const data = await getEditionDraftData(date);
  if (!data) return null;
  const { sections, source } = await draftDailyBrief(data);
  return {
    date,
    kind: "daily",
    title: dailyDraftTitle(date),
    asOf: data.asOf,
    sections,
    provenance: { generator: source, edition: date },
    changeNote: source === "llm" ? "Draf awal dari LLM drafter" : "Draf awal dari templat edisi",
  };
}

/** "Buat draft dari edisi": template (or LLM hook) daily brief for the chosen edition. */
export async function createDraftFromEditionAction(form: FormData): Promise<void> {
  const user = await requireCapability("buat_draf_laporan");
  const date = await resolveEditionDate(String(form.get("d") ?? ""));
  const draft = date ? await dailyDraft(date) : null;
  if (!draft) redirect("/laporan?galat=edisi");
  redirect(`/laporan/${await insertDraft(user, draft)}`);
}

const issueKey = z.string().regex(/^[a-z0-9-]{1,64}$/);
const quickForm = z.object({ jenis: z.enum(["daily", "flash", "presiden", "program", "kl"]), d: z.iso.date(), isu: issueKey.optional() });

/** "Generate cepat": one of the five report drafts from the edition's stored data (lib/reports/quick.ts). */
export async function createQuickDraftAction(form: FormData): Promise<void> {
  const user = await requireCapability("buat_draf_laporan");
  const parsed = quickForm.safeParse({ jenis: form.get("jenis"), d: form.get("d"), isu: form.get("isu") || undefined });
  if (!parsed.success) redirect("/laporan?galat=input");
  const { jenis } = parsed.data;
  const date = await resolveEditionDate(parsed.data.d);
  if (!date || date !== parsed.data.d) redirect("/laporan?galat=edisi");
  const back = `/laporan?galat=kosong&cepat=${jenis}`;
  const template = (sections: BriefSection[], title: string, extra: Record<string, unknown> = {}, asOf: Date | null = null): NewDraft => ({
    date,
    kind: QUICK_REPORTS.find((q) => q.id === jenis)!.kind,
    title,
    asOf,
    sections,
    provenance: { generator: "template", report: jenis, edition: date, ...extra },
    changeNote: "Draf awal dari Generate cepat",
  });

  let draft: NewDraft | null = null;
  switch (jenis) {
    case "daily":
      draft = await dailyDraft(date);
      break;
    case "flash": {
      if (!parsed.data.isu) redirect(`/laporan?galat=isu&cepat=flash`);
      const data = await getFlashData(date, parsed.data.isu);
      if (data) draft = template(buildFlashDraft(data), flashTitle(data.issue.name, date), { issue: data.issue.key }, data.asOf);
      break;
    }
    case "presiden": {
      const data = await getPresidenDraftData(date);
      if (data) draft = template(buildPresidenDraft(data), quickTitle("presiden", date), {}, data.window.to);
      break;
    }
    case "program": {
      const data = await getProgramData(date);
      if (data) draft = template(buildProgramDraft(data), quickTitle("program", date), { programEdition: data.editionDate });
      break;
    }
    case "kl": {
      const data = await getKlData(date);
      if (data.counts.total > 0 || data.vm.length > 0) draft = template(buildKlDraft(data), quickTitle("kl", date), { register: data.registerDate });
      break;
    }
  }
  if (!draft) redirect(back);
  redirect(`/laporan/${await insertDraft(user, draft)}`);
}

const topicForm = z.object({ topik: z.string().trim().min(TOPIC_MIN).max(TOPIC_MAX), d: z.iso.date() });

/**
 * "Report Topik Custom": parse the request (type, issue, date, keywords) with rules over our own data. A tracked
 * issue → issue report; else keywords found in the stored articles → keyword report; else back with clarify chips.
 */
export async function createTopicDraftAction(form: FormData): Promise<void> {
  const user = await requireCapability("buat_draf_laporan");
  const parsed = topicForm.safeParse({ topik: form.get("topik"), d: form.get("d") });
  if (!parsed.success) redirect("/laporan?galat=topik#topik");
  const { topik } = parsed.data;
  const editions = (await listEditions()).map((e) => e.date);
  const base = await resolveEditionDate(parsed.data.d);
  if (!base) redirect("/laporan?galat=edisi");
  const issues = await listAllIssues();
  const req = parseTopicRequest(topik, issues, base);
  const picked = pickEdition(req.date, editions, base);
  const note = picked.exact ? undefined : `Edisi ${fmtDate(req.date)} tidak ada; dipakai edisi ${fmtDate(picked.date)}.`;
  const prov = { generator: "template", report: "topik", edition: picked.date, request: req.raw, type: req.type };
  const clarify = `/laporan?${new URLSearchParams({ topik, klarifikasi: "1", d: base })}#topik`;

  let draft: NewDraft | null = null;
  if (req.issueKey) {
    const data = await getFlashData(picked.date, req.issueKey);
    if (data) {
      draft = {
        date: picked.date,
        kind: "topic",
        title: flashTitle(data.issue.name, picked.date, req.type),
        asOf: data.asOf,
        sections: buildFlashDraft(data, req.type, note),
        provenance: { ...prov, issue: data.issue.key },
        changeNote: "Draf awal dari Report Topik Custom",
      };
    }
  }
  // No tracked issue, or the issue has no snapshot that day: search the words (else the issue's short name).
  const issue = issues.find((i) => i.key === req.issueKey);
  const terms = req.terms.length > 0 ? req.terms : issue ? (issue.shortName ?? issue.name).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3) : [];
  if (!draft && terms.length > 0) {
    const data = await getKeywordData(terms.slice(0, 5), picked.date);
    if (data.total > 0) {
      draft = {
        date: picked.date,
        kind: "topic",
        title: keywordTitle(data.terms, picked.date),
        asOf: data.window.to,
        sections: buildKeywordDraft(data, note),
        provenance: { ...prov, terms: data.terms },
        changeNote: "Draf awal dari Report Topik Custom",
      };
    }
  }
  if (!draft) redirect(clarify);
  redirect(`/laporan/${await insertDraft(user, draft)}`);
}

/** First free title: `base`, `base (2)`, … (titles are unique per edition date and kind). */
async function freeTitle(tx: TxSql, date: string, kind: string, base: string): Promise<string> {
  const taken = await tx<{ title: string }[]>`
    select title from briefs where edition_date = ${date} and kind = ${kind} and title like ${`${base}%`}`;
  const titles = new Set(taken.map((t) => t.title));
  let title = base;
  for (let n = 2; titles.has(title); n++) title = `${base} (${n})`;
  return title;
}

const rangeForm = z.object({
  r: z.enum(["3d", "7d", "30d"]).optional(),
  d: z.iso.date().optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});

/** "Buat laporan periode": template period report over the chooser's range (?r / ?from&to, as in the URL). */
export async function createPeriodDraftAction(form: FormData): Promise<void> {
  const user = await requireCapability("buat_draf_laporan");
  const parsed = rangeForm.safeParse(Object.fromEntries(["r", "d", "from", "to"].flatMap((k) => (form.get(k) ? [[k, String(form.get(k))]] : []))));
  const page = parsed.success ? await resolvePageRange(parsed.data) : null;
  if (!page || page.state.mode !== "range") redirect("/laporan?galat=periode");
  if (page.coverage.available === 0) redirect("/laporan?galat=periode-kosong");
  const data = await getPeriodDraftData(page);
  const sections = buildPeriodDraft(data);
  const period = { ...page.span, ...(page.state.preset ? { preset: page.state.preset } : {}) };
  // The brief hangs off the newest edition in the period (briefs.edition_date references editions).
  const anchor = data.editions[data.editions.length - 1].date;

  const id = await sql.begin(async (tx) => {
    const title = await freeTitle(tx, anchor, "period", periodTitle(period));
    const [b] = await tx<{ id: string }[]>`
      insert into briefs (edition_date, kind, title, created_by, as_of, provenance)
      values (${anchor}, 'period', ${title}, ${user.id}, ${page.window.to},
              ${tx.json({ generator: "template", period, coverage: { ...page.coverage } })})
      returning id`;
    await tx`
      insert into brief_versions (brief_id, version, content, author_id, change_note)
      values (${b.id}, 1, ${tx.json({ sections } as never)}, ${user.id}, 'Draf awal dari templat periode')`;
    await writeAudit(
      { actorId: user.id, action: "brief.create", targetType: "brief", targetId: b.id, meta: { kind: "period", period, coverage: page.coverage, source: "template" } },
      tx,
    );
    return b.id;
  });
  redirect(`/laporan/${id}`);
}

export interface StepUpState {
  error?: string;
  next?: string;
}

/** Re-enter the TOTP code to unlock downloads for 10 minutes (same budget/replay rules as login MFA). */
export async function stepUpAction(_prev: StepUpState, form: FormData): Promise<StepUpState> {
  const user = await requireCapability("unduh_pdf");
  const session = await getSession();
  if (!session) redirect("/login");
  const next = stepUpNext(form.get("next"));
  const code = String(form.get("code") ?? "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(code)) return { error: "Kode harus 6 digit." };
  const ip = await requestIp();
  const status = await checkMfaCode(user.id, code);
  if (status === "locked") return { error: "Terlalu banyak kode salah. Coba lagi dalam 15 menit." };
  if (status === "bad") {
    await writeAudit({ actorId: user.id, action: "auth.step_up_failed", ip });
    return { error: "Kode tidak valid atau sudah dipakai. Coba kode berikutnya." };
  }
  await setStepUpCookie(session);
  await writeAudit({ actorId: user.id, action: "auth.step_up", ip, meta: { next } });
  return { next };
}
