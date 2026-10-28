"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import type { ReportActions } from "@/components/reports/ReportActions";
import { olrPost, useOlrPost } from "@/lib/olr/client/olrPost";
import { invalidateAfter } from "@/lib/olr/client/invalidate";
import type { OlrLaporanHref } from "@/lib/olr/types";
import type { JobState } from "@/lib/reports/job-ops";

/** Every /laporan payload (list and briefs) is stale after a mutation. */
export const LAPORAN_API = "/api/olr/laporan";

type Result = { ok: true; version?: number; unchanged?: boolean } | { ok: false; error: string; conflict?: boolean };

/** olrPost that answers like the server action: a failed request (403/404/5xx, offline) becomes {ok: false, error}. */
const post = <T extends Result>(path: string, body: unknown): Promise<T> =>
  olrPost<T>(path, body).catch((e: unknown) => ({ ok: false, error: e instanceof Error ? e.message : String(e) }) as T);

const BRIEF = "/api/olr/actions/laporan-brief";
const JOB = "/api/olr/actions/laporan-job";
const DAILY = "/api/olr/actions/laporan-daily";

/** ReportActionsContext value for the OLR build: the JSON routes, then refetch the page payload. */
export const OLR_REPORT_ACTIONS: ReportActions = {
  saveBrief: (input) => post(BRIEF, { op: "save", input }),
  submitBrief: (briefId) => post(BRIEF, { op: "submit", briefId }),
  approveBrief: (briefId, comment) => post(BRIEF, { op: "approve", briefId, comment }),
  requestChanges: (briefId, comment) => post(BRIEF, { op: "request_changes", briefId, comment }),
  jobState: (id) => olrPost<{ state: JobState | null }>(JOB, { op: "state", id }).then((r) => r.state),
  submitJob: (id) => post(JOB, { op: "submit", id }),
  publishJob: (id) => post(JOB, { op: "publish", id }),
  rejectJob: (id) => post(JOB, { op: "reject", id }),
  publishDaily: (id) => post(DAILY, { op: "publish", id }),
  rejectDaily: (id) => post(DAILY, { op: "reject", id }),
  withdrawDaily: (id) => post(DAILY, { op: "withdraw", id }),
  stepUp: (_prev, form) =>
    olrPost<{ next?: string; error?: string }>("/api/olr/actions/laporan-step-up", { next: String(form.get("next") ?? ""), code: String(form.get("code") ?? "") }).catch(
      (e: unknown) => ({ error: e instanceof Error ? e.message : String(e) }),
    ),
  refresh: () => invalidateAfter("laporan"),
};

/**
 * A form action for a redirecting server action: Generate laporan (no `kind`), or Generate cepat / Report Topik /
 * laporan periode (`kind` for /api/olr/actions/laporan-draft). Posts the form's fields, then opens the href the route
 * answers. Errors toast, like production.
 */
export function useHrefAction(path: string, kind?: "quick" | "topic" | "period"): (form: FormData) => Promise<void> {
  const router = useRouter();
  const send = useOlrPost();
  return useCallback(
    async (form: FormData) => {
      const fields = Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v)]));
      const res = await send<OlrLaporanHref>(path, kind ? { kind, form: fields } : fields);
      if (res) {
        invalidateAfter("laporan");
        router.push(res.href);
      }
    },
    [kind, path, router, send],
  );
}
