"use client";

import { createContext, useContext, useMemo } from "react";
import { useRouter } from "next/navigation";
import { approveBriefAction, requestChangesAction, saveBriefAction, stepUpAction, submitBriefAction } from "@/lib/reports/actions";
import type { ActionResult, SaveBriefInput, StepUpState } from "@/lib/reports/brief-ops";
import { publishDailyAction, rejectDailyAction, withdrawDailyAction } from "@/lib/reports/daily-actions";
import {
  publishReportJobAction,
  rejectReportJobAction,
  reportJobStateAction,
  submitReportJobAction,
} from "@/lib/reports/generate-actions";
import type { JobActionResult, JobState } from "@/lib/reports/job-ops";

/**
 * The /laporan client components' mutations. Production uses the server actions and router.refresh(); the OLR build
 * (app/(app)/laporan/*.olr.tsx) provides JSON-route versions and refetches its payload, since its server has no database.
 */
export interface ReportActions {
  saveBrief: (input: SaveBriefInput) => Promise<ActionResult>;
  submitBrief: (briefId: string) => Promise<ActionResult>;
  approveBrief: (briefId: string, comment: string) => Promise<ActionResult>;
  requestChanges: (briefId: string, comment: string) => Promise<ActionResult>;
  jobState: (id: number) => Promise<JobState | null>;
  submitJob: (id: number) => Promise<JobActionResult>;
  publishJob: (id: number) => Promise<JobActionResult>;
  rejectJob: (id: number) => Promise<JobActionResult>;
  publishDaily: (id: number) => Promise<JobActionResult>;
  rejectDaily: (id: number) => Promise<JobActionResult>;
  withdrawDaily: (id: number) => Promise<JobActionResult>;
  stepUp: (prev: StepUpState, form: FormData) => Promise<StepUpState>;
  /** Reload the page data after a mutation; null = router.refresh(). */
  refresh: (() => void) | null;
}

export const ReportActionsContext = createContext<ReportActions>({
  saveBrief: saveBriefAction,
  submitBrief: submitBriefAction,
  approveBrief: approveBriefAction,
  requestChanges: requestChangesAction,
  jobState: reportJobStateAction,
  submitJob: submitReportJobAction,
  publishJob: publishReportJobAction,
  rejectJob: rejectReportJobAction,
  publishDaily: publishDailyAction,
  rejectDaily: rejectDailyAction,
  withdrawDaily: withdrawDailyAction,
  stepUp: stepUpAction,
  refresh: null,
});

/** The actions, with `refresh` resolved (router.refresh() unless the provider gives one). */
export function useReportActions(): ReportActions & { refresh: () => void } {
  const router = useRouter();
  const a = useContext(ReportActionsContext);
  return useMemo(() => ({ ...a, refresh: a.refresh ?? (() => router.refresh()) }), [a, router]);
}
