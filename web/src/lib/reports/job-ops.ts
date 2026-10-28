import "server-only";

// "Generate laporan" jobs and the pipeline's daily PDFs: the logic behind generate-actions.ts / daily-actions.ts and
// their OLR JSON routes (app/api/olr/actions/laporan-*). Callers check the capability first; inputs are validated here.

import { z } from "zod";
import { sql } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { resolveEditionDate } from "@/lib/edition";
import { getReportJob, type ReportJob } from "@/lib/queries/report-jobs";
import { listAllIssues } from "@/lib/queries/quick-reports";
import type { DailyKind } from "./daily";
import { canReviewJob, canSeeJob, canSubmitJob, GENERATE_KINDS, specOf, TOPIC_MAX, TOPIC_MIN } from "./generate";

export type JobActionResult = { ok: true } | { ok: false; error: string };
export type DailyActionResult = JobActionResult;

const positive = z.number().int().positive();

const form = z.object({
  jenis: z.enum(GENERATE_KINDS),
  d: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  isu: z.string().min(1).max(64).optional(),
  topik: z.string().trim().min(TOPIC_MIN).max(TOPIC_MAX).optional(),
});

/**
 * Generate (buat_draf_laporan): queue one report for the worker; returns the URL that opens it in the preview
 * (?laporan=<id>), or /laporan?galat=… The report is private to the requester until Terbitkan.
 */
export async function generateReportHref(user: SessionUser, input: { jenis: unknown; d: unknown; isu?: unknown; topik?: unknown }): Promise<string> {
  const parsed = form.safeParse({ jenis: input.jenis, d: input.d, isu: input.isu || undefined, topik: input.topik || undefined });
  if (!parsed.success) return "/laporan?galat=input#generate";
  const { jenis, isu, topik } = parsed.data;
  const spec = specOf(jenis);
  if (!spec.ready) return "/laporan?galat=belum#generate";
  const date = await resolveEditionDate(parsed.data.d);
  if (!date || date !== parsed.data.d) return "/laporan?galat=edisi#generate";
  if (spec.input === "topic" && !topik) return "/laporan?galat=topik#generate";
  if (spec.input === "issue" && !(isu && (await listAllIssues()).some((i) => i.key === isu))) return "/laporan?galat=isu#generate";
  const params = spec.input === "issue" ? { issue: isu } : spec.input === "topic" ? { request: topik } : {};

  const id = await sql.begin(async (tx) => {
    const [row] = await tx<{ id: number }[]>`
      insert into report_jobs (kind, edition_date, params, requested_by) values (${jenis}, ${date}, ${tx.json(params)}, ${user.id})
      returning id`;
    await writeAudit(
      { actorId: user.id, action: "report_job.create", targetType: "report_job", targetId: String(row.id), meta: { kind: jenis, date, ...params } },
      tx,
    );
    return row.id;
  });
  return `/laporan?d=${date}&laporan=${id}#generate`;
}

export interface JobState {
  status: ReportJob["status"];
  stage: ReportJob["stage"];
  progress: number;
  error: string | null;
}

/** What the progress bar needs, nothing else (no PDF/HTML); null = gone or not this user's to see. */
export async function reportJobState(user: SessionUser, id: unknown): Promise<JobState | null> {
  if (!positive.safeParse(id).success) return null;
  const job = await getReportJob(id as number);
  if (!job || !canSeeJob(user, job)) return null;
  return { status: job.status, stage: job.stage, progress: job.progress, error: job.error };
}

/** Terbitkan (buat_draf_laporan): the requester sends a finished report for approval by someone else. */
export async function submitReportJob(user: SessionUser, id: unknown): Promise<JobActionResult> {
  const job = positive.safeParse(id).success ? await getReportJob(id as number) : null;
  if (!job || !canSubmitJob(user, job)) return { ok: false, error: "Laporan ini tidak bisa diajukan. Muat ulang halaman." };
  const done = await sql.begin(async (tx) => {
    const [r] = await tx<{ id: number }[]>`
      update report_jobs set publication = 'in_review', submitted_at = now(), reviewed_by = null
      where id = ${job.id} and requested_by = ${user.id} and status = 'done' and publication in ('private', 'rejected')
      returning id`;
    if (r) await writeAudit({ actorId: user.id, action: "report_job.submit", targetType: "report_job", targetId: String(job.id), meta: { kind: job.kind } }, tx);
    return !!r;
  });
  return done ? { ok: true } : { ok: false, error: "Laporan sudah diajukan. Muat ulang halaman." };
}

/** Publish or reject a submitted report (setujui_terbitkan_laporan, never the requester). Only an in_review row changes. */
export async function reviewReportJob(user: SessionUser, id: unknown, to: "published" | "rejected"): Promise<JobActionResult> {
  const job = positive.safeParse(id).success ? await getReportJob(id as number) : null;
  if (!job || !canReviewJob(user, job)) return { ok: false, error: "Laporan sudah ditinjau atau bukan untuk Anda tinjau. Muat ulang halaman." };
  const published = to === "published";
  const done = await sql.begin(async (tx) => {
    const [r] = await tx<{ id: number }[]>`
      update report_jobs set publication = ${to}, reviewed_by = ${user.id}, published_at = case when ${published} then now() end
      where id = ${job.id} and publication = 'in_review' and requested_by <> ${user.id}
      returning id`;
    if (r)
      await writeAudit(
        { actorId: user.id, action: published ? "report_job.publish" : "report_job.reject", targetType: "report_job", targetId: String(job.id), meta: { kind: job.kind } },
        tx,
      );
    return !!r;
  });
  return done ? { ok: true } : { ok: false, error: "Laporan sudah ditinjau. Muat ulang halaman." };
}

/**
 * Publish (Terbitkan) or reject (Tolak) a pipeline-built daily draft (setujui_terbitkan_laporan). Only a draft
 * changes, so two reviewers acting at once cannot both win; publishing makes it downloadable for every role and
 * queues it for the Lark DM.
 */
export async function reviewDaily(user: SessionUser, reportId: unknown, to: "published" | "rejected"): Promise<DailyActionResult> {
  const id = positive.safeParse(reportId);
  if (!id.success) return { ok: false, error: "Laporan tidak valid." };
  const published = to === "published";
  const row = await sql.begin(async (tx) => {
    const [r] = await tx<{ kind: DailyKind; editionDate: string }[]>`
      update generated_reports
      set status = ${to}, published_by = ${published ? user.id : null}, published_at = case when ${published} then now() end
      where id = ${id.data} and status = 'draft'
      returning kind, edition_date`;
    if (r) {
      await writeAudit(
        {
          actorId: user.id,
          action: published ? "report.publish" : "report.reject",
          targetType: "generated_report",
          targetId: String(id.data),
          meta: { kind: r.kind, date: r.editionDate },
        },
        tx,
      );
    }
    return r;
  });
  if (!row) return { ok: false, error: "Laporan sudah ditinjau atau tidak ada lagi. Muat ulang halaman." };
  return { ok: true };
}

/**
 * Tarik (ajukan_laporan): a published report goes back to a draft, so Viewers no longer see it and the next pipeline
 * run for that date (deploy/imac/README.md) may rebuild it. delivered_at is kept: a re-publish is not sent to Lark again.
 */
export async function withdrawDaily(user: SessionUser, reportId: unknown): Promise<DailyActionResult> {
  const id = positive.safeParse(reportId);
  if (!id.success) return { ok: false, error: "Laporan tidak valid." };
  const row = await sql.begin(async (tx) => {
    const [r] = await tx<{ kind: DailyKind; editionDate: string }[]>`
      update generated_reports set status = 'draft', published_by = null, published_at = null
      where id = ${id.data} and status = 'published'
      returning kind, edition_date`;
    if (r) {
      await writeAudit(
        {
          actorId: user.id,
          action: "report.withdraw",
          targetType: "generated_report",
          targetId: String(id.data),
          meta: { kind: r.kind, date: r.editionDate },
        },
        tx,
      );
    }
    return r;
  });
  if (!row) return { ok: false, error: "Laporan sudah ditarik atau tidak ada lagi. Muat ulang halaman." };
  return { ok: true };
}
