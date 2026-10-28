"use server";

// Public server actions: each checks the capability itself; validation and audit live in job-ops.ts (shared with
// the OLR JSON routes).

import { requireCapability } from "@/lib/auth";
import { reviewDaily, withdrawDaily, type DailyActionResult } from "./job-ops";

export type { DailyActionResult } from "./job-ops";

/** Terbitkan a pipeline-built draft: downloadable for every role and queued for the Lark DM. */
export async function publishDailyAction(reportId: number): Promise<DailyActionResult> {
  return reviewDaily(await requireCapability("setujui_terbitkan_laporan"), reportId, "published");
}

/** Tolak a pipeline-built draft. */
export async function rejectDailyAction(reportId: number): Promise<DailyActionResult> {
  return reviewDaily(await requireCapability("setujui_terbitkan_laporan"), reportId, "rejected");
}

/** Tarik: a published report goes back to a draft (Viewers no longer see it). */
export async function withdrawDailyAction(reportId: number): Promise<DailyActionResult> {
  return withdrawDaily(await requireCapability("ajukan_laporan"), reportId);
}
