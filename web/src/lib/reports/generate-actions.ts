"use server";

// Public server actions: each checks the capability itself and validates its input.

import { redirect } from "next/navigation";
import { z } from "zod";
import { sql } from "@/lib/db";
import { requireCapability, requireUser } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { resolveEditionDate } from "@/lib/edition";
import { getReportJob, type ReportJob } from "@/lib/queries/report-jobs";
import { listAllIssues } from "@/lib/queries/quick-reports";
import { canReviewJob, canSeeJob, canSubmitJob, GENERATE_KINDS, specOf, TOPIC_MAX, TOPIC_MIN } from "./generate";

export type JobActionResult = { ok: true } | { ok: false; error: string };

const form = z.object({
  jenis: z.enum(GENERATE_KINDS),
  d: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  isu: z.string().min(1).max(64).optional(),
  topik: z.string().trim().min(TOPIC_MIN).max(TOPIC_MAX).optional(),
});

/**
 * Generate: queue one report for the worker and open it in the preview (?laporan=<id>), where the progress bar polls
 * it. The report is private to the requester until Terbitkan.
 */
export async function generateReportAction(data: FormData): Promise<void> {
  const user = await requireCapability("buat_draf_laporan");
  const parsed = form.safeParse({
    jenis: data.get("jenis"),
    d: data.get("d"),
    isu: data.get("isu") || undefined,
    topik: data.get("topik") || undefined,
  });
  if (!parsed.success) redirect("/laporan?galat=input#generate");
  const { jenis, isu, topik } = parsed.data;
  const spec = specOf(jenis);
  if (!spec.ready) redirect("/laporan?galat=belum#generate");
  const date = await resolveEditionDate(parsed.data.d);
  if (!date || date !== parsed.data.d) redirect("/laporan?galat=edisi#generate");
  if (spec.input === "topic" && !topik) redirect("/laporan?galat=topik#generate");
  if (spec.input === "issue" && !(isu && (await listAllIssues()).some((i) => i.key === isu))) redirect("/laporan?galat=isu#generate");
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
  redirect(`/laporan?d=${date}&laporan=${id}#generate`);
}

export interface JobState {
  status: ReportJob["status"];
  stage: ReportJob["stage"];
  progress: number;
  error: string | null;
}

/** What the progress bar needs, nothing else (no PDF/HTML); null = gone or not this user's to see. */
export async function reportJobStateAction(id: number): Promise<JobState | null> {
  const user = await requireUser();
  if (!z.number().int().positive().safeParse(id).success) return null;
  const job = await getReportJob(id);
  if (!job || !canSeeJob(user, job)) return null;
  return { status: job.status, stage: job.stage, progress: job.progress, error: job.error };
}

/** Terbitkan: the requester sends a finished report for approval by someone else. */
export async function submitReportJobAction(id: number): Promise<JobActionResult> {
  const user = await requireCapability("buat_draf_laporan");
  const job = z.number().int().positive().safeParse(id).success ? await getReportJob(id) : null;
  if (!job || !canSubmitJob(user, job)) return { ok: false, error: "Laporan ini tidak bisa diajukan. Muat ulang halaman." };
  const done = await sql.begin(async (tx) => {
    const [r] = await tx<{ id: number }[]>`
      update report_jobs set publication = 'in_review', submitted_at = now(), reviewed_by = null
      where id = ${id} and requested_by = ${user.id} and status = 'done' and publication in ('private', 'rejected')
      returning id`;
    if (r) await writeAudit({ actorId: user.id, action: "report_job.submit", targetType: "report_job", targetId: String(id), meta: { kind: job.kind } }, tx);
    return !!r;
  });
  return done ? { ok: true } : { ok: false, error: "Laporan sudah diajukan. Muat ulang halaman." };
}

/** Publish or reject a submitted report (setujui_terbitkan_laporan, never the requester). Only an in_review row changes. */
async function review(id: number, to: "published" | "rejected"): Promise<JobActionResult> {
  const user = await requireCapability("setujui_terbitkan_laporan");
  const job = z.number().int().positive().safeParse(id).success ? await getReportJob(id) : null;
  if (!job || !canReviewJob(user, job)) return { ok: false, error: "Laporan sudah ditinjau atau bukan untuk Anda tinjau. Muat ulang halaman." };
  const published = to === "published";
  const done = await sql.begin(async (tx) => {
    const [r] = await tx<{ id: number }[]>`
      update report_jobs set publication = ${to}, reviewed_by = ${user.id}, published_at = case when ${published} then now() end
      where id = ${id} and publication = 'in_review' and requested_by <> ${user.id}
      returning id`;
    if (r)
      await writeAudit(
        { actorId: user.id, action: published ? "report_job.publish" : "report_job.reject", targetType: "report_job", targetId: String(id), meta: { kind: job.kind } },
        tx,
      );
    return !!r;
  });
  return done ? { ok: true } : { ok: false, error: "Laporan sudah ditinjau. Muat ulang halaman." };
}

export async function publishReportJobAction(id: number): Promise<JobActionResult> {
  return review(id, "published");
}

export async function rejectReportJobAction(id: number): Promise<JobActionResult> {
  return review(id, "rejected");
}
