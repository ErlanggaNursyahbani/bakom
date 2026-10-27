import "server-only";
import { sql } from "@/lib/db";
import type { GenerateKind, JobStage, JobStatus, Publication } from "@/lib/reports/generate";

export interface ReportJob {
  id: number;
  kind: GenerateKind;
  editionDate: string;
  params: { issue?: string; request?: string };
  requestedBy: string;
  requesterName: string;
  status: JobStatus;
  stage: JobStage | null;
  progress: number;
  error: string | null;
  filename: string | null;
  sizeBytes: number | null;
  summary: string | null;
  narrativeSource: "llm" | "template" | null;
  sample: boolean;
  publication: Publication;
  createdAt: Date;
  finishedAt: Date | null;
  publishedAt: Date | null;
}

// A function, not a constant: building the fragment at import opens the pool during `next build`.
const columns = () => sql`
  j.id, j.kind, j.edition_date, j.params, j.requested_by, u.name as requester_name, j.status, j.stage, j.progress,
  j.error, j.filename, octet_length(j.pdf) as size_bytes, j.summary, j.narrative_source, j.sample, j.publication,
  j.created_at, j.finished_at, j.published_at`;

/**
 * The reports this user may open, newest first: their own, the submitted ones they may review, and every published
 * one (canSeeJob's rule as SQL). `reviewer` = setujui_terbitkan_laporan.
 */
export function listReportJobs(user: { id: string }, reviewer: boolean, limit = 12) {
  return sql<ReportJob[]>`
    select ${columns()} from report_jobs j join users u on u.id = j.requested_by
    where j.requested_by = ${user.id} or j.publication = 'published'
       or (${reviewer} and j.publication = 'in_review')
    order by j.created_at desc limit ${limit}`;
}

/** One job without its PDF/HTML; the caller checks canSeeJob. */
export async function getReportJob(id: number): Promise<ReportJob | null> {
  const [row] = await sql<ReportJob[]>`select ${columns()} from report_jobs j join users u on u.id = j.requested_by where j.id = ${id}`;
  return row ?? null;
}

/** The stored PDF or HTML of a finished job; the caller checks canSeeJob. */
export async function getReportJobFile(id: number, format: "pdf" | "html") {
  const [row] =
    format === "pdf"
      ? await sql<(ReportJob & { body: Uint8Array })[]>`
          select ${columns()}, j.pdf as body from report_jobs j join users u on u.id = j.requested_by where j.id = ${id} and j.status = 'done'`
      : await sql<(ReportJob & { body: string })[]>`
          select ${columns()}, j.html as body from report_jobs j join users u on u.id = j.requested_by where j.id = ${id} and j.status = 'done'`;
  return row ?? null;
}
