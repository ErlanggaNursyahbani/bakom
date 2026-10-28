"use server";

// Public server actions: each checks the capability itself; validation and audit live in job-ops.ts (shared with
// the OLR JSON routes).

import { redirect } from "next/navigation";
import { requireCapability, requireUser } from "@/lib/auth";
import { generateReportHref, reportJobState, reviewReportJob, submitReportJob, type JobActionResult, type JobState } from "./job-ops";

export type { JobActionResult, JobState } from "./job-ops";

/**
 * Generate: queue one report for the worker and open it in the preview (?laporan=<id>), where the progress bar polls
 * it. The report is private to the requester until Terbitkan.
 */
export async function generateReportAction(data: FormData): Promise<void> {
  const user = await requireCapability("buat_draf_laporan");
  redirect(await generateReportHref(user, { jenis: data.get("jenis"), d: data.get("d"), isu: data.get("isu"), topik: data.get("topik") }));
}

/** What the progress bar needs, nothing else (no PDF/HTML); null = gone or not this user's to see. */
export async function reportJobStateAction(id: number): Promise<JobState | null> {
  return reportJobState(await requireUser(), id);
}

/** Terbitkan: the requester sends a finished report for approval by someone else. */
export async function submitReportJobAction(id: number): Promise<JobActionResult> {
  return submitReportJob(await requireCapability("buat_draf_laporan"), id);
}

/** Publish or reject a submitted report (setujui_terbitkan_laporan, never the requester). */
export async function publishReportJobAction(id: number): Promise<JobActionResult> {
  return reviewReportJob(await requireCapability("setujui_terbitkan_laporan"), id, "published");
}

export async function rejectReportJobAction(id: number): Promise<JobActionResult> {
  return reviewReportJob(await requireCapability("setujui_terbitkan_laporan"), id, "rejected");
}
