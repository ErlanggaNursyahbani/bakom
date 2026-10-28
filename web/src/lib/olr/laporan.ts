import "server-only";
import { NextResponse } from "next/server";
import type { PreviewJob } from "@/components/reports/GeneratePreview";
import { auditView } from "@/lib/audit";
import { can, getApiUser, type SessionUser } from "@/lib/auth";
import { canDownloadBrief, type Capability } from "@/lib/auth/capabilities";
import { fmtDate } from "@/lib/format";
import { listDailyReports } from "@/lib/queries/daily-reports";
import { listIssuesOn } from "@/lib/queries/quick-reports";
import { editionsIn, resolvePageRange } from "@/lib/queries/range";
import { getReportJob, listReportJobs } from "@/lib/queries/report-jobs";
import { countBriefs, getBrief, getVersionSections, listApprovals, listBriefs, listVersions, shownVersion } from "@/lib/queries/reports";
import { canReviewDaily, canWithdrawDaily, groupByDate } from "@/lib/reports/daily";
import { diffSections } from "@/lib/reports/diff";
import { canReviewJob, canSeeJob, canSubmitJob, specOf } from "@/lib/reports/generate";
import { can as workflowCan, canView, parseStatusTab } from "@/lib/reports/workflow";
import { getSetting } from "@/lib/settings";
import type { OlrLaporan, OlrLaporanBrief } from "./types";

/**
 * /api/olr/laporan* payloads: the same queries and rules as (app)/laporan/page.tsx and (app)/laporan/[id]/page.tsx.
 * Callers ran getApiUser().
 */

type Params = Record<string, string | undefined>;

/**
 * Route auth with the server pages' and actions' semantics: no full session → 401 (useOlr/olrPost send the user to
 * /login); missing `capability` → 404 (requireCapability's notFound()).
 */
export async function laporanUser(capability?: Capability): Promise<SessionUser | NextResponse> {
  const user = await getApiUser();
  if (!user) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  if (capability && !can(user, capability)) return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });
  return user;
}

/** /laporan: briefs inbox (?tab=), daily PDFs, Generate laporan jobs and the selected one (?laporan=), drafting inputs. */
export async function laporanPage(user: SessionUser, params: Params): Promise<OlrLaporan> {
  const tab = parseStatusTab(params.tab);
  const reviewer = can(user, "setujui_terbitkan_laporan");
  const laporan = Number(params.laporan);
  const [counts, rows, page, fourEyes, daily, jobs, picked] = await Promise.all([
    countBriefs(user),
    listBriefs(tab, user),
    resolvePageRange(params),
    getSetting("four_eyes"),
    listDailyReports(user),
    listReportJobs(user, reviewer),
    Number.isInteger(laporan) && laporan > 0 ? getReportJob(laporan) : Promise.resolve(null),
  ]);
  const job = picked && canSeeJob(user, picked) ? picked : null;
  const preview: PreviewJob | null = job && {
    id: job.id,
    kind: job.kind,
    title: `${specOf(job.kind).label} · ${fmtDate(job.editionDate)}`,
    status: job.status,
    stage: job.stage,
    progress: job.progress,
    error: job.error,
    filename: job.filename,
    sizeBytes: job.sizeBytes,
    summary: job.summary,
    sample: job.sample,
    narrativeSource: job.narrativeSource,
    publication: job.publication,
    canSubmit: canSubmitJob(user, job),
    canReview: canReviewJob(user, job),
  };
  // Generate cepat and Report Topik use the selected day, or the range's last day.
  const edition = page?.span.to ?? null;
  const drafter = can(user, "buat_draf_laporan");
  const [editions, issues] = await Promise.all([
    page?.state.mode === "range" ? editionsIn(page.span) : Promise.resolve([]),
    drafter && edition ? listIssuesOn(edition) : Promise.resolve([]),
  ]);
  return {
    userId: user.id,
    tab,
    drafter,
    counts,
    rows,
    page,
    fourEyes: fourEyes.enabled,
    daily: groupByDate(daily),
    dailyRoles: { reviewer: canReviewDaily(user), withdrawer: canWithdrawDaily(user), viewer: !drafter },
    jobs,
    selected: job?.id ?? null,
    preview,
    edition,
    editions,
    issues: issues.map((i) => ({ key: i.key, name: i.name, vm: i.vm })),
  } as unknown as OlrLaporan;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** /laporan/[id] (?bandingkan=): null = not found or not visible (404, like notFound()). Audited as a page view. */
export async function laporanBrief(user: SessionUser, id: string, bandingkan: string | undefined): Promise<OlrLaporanBrief | null> {
  if (!UUID.test(id)) return null;
  const [brief, versions, approvals, fourEyes] = await Promise.all([getBrief(id), listVersions(id), listApprovals(id), getSetting("four_eyes")]);
  if (!brief || !canView(brief, user)) return null;
  await auditView(user.id, `/laporan/${id}`, { status: brief.status, version: brief.currentVersion });

  const version = shownVersion(brief);
  const compare = Number(bandingkan);
  const comparing = Number.isInteger(compare) && compare > 1 && versions.some((v) => v.version === compare);
  const [sections, diffs] = await Promise.all([
    getVersionSections(id, version),
    comparing ? Promise.all([getVersionSections(id, compare - 1), getVersionSections(id, compare)]).then(([a, b]) => diffSections(a, b)) : null,
  ]);
  const state = { status: brief.status, contributorIds: brief.contributorIds, fourEyes: fourEyes.enabled };
  return {
    brief,
    versions,
    approvals,
    sections,
    compare: comparing ? compare : null,
    diffs,
    editable: workflowCan("edit", state, user).ok,
    checks: { approve: workflowCan("approve", state, user), submit: workflowCan("submit", state, user), review: workflowCan("request_changes", state, user) },
    downloadable: canDownloadBrief(user, brief.status),
  } as unknown as OlrLaporanBrief;
}
