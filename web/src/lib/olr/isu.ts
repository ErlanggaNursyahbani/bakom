import "server-only";
import { matchActor, parseProfileQuery } from "@/components/issues/actorDb";
import { stanceByCluster } from "@/components/issues/actors";
import { isIssueKey } from "@/components/issues/model";
import { addDays, rangeParams as keepRangeParams } from "@/lib/range";
import { auditView, writeAudit } from "@/lib/audit";
import { can, type SessionUser } from "@/lib/auth";
import { getRunning } from "@/lib/edition";
import { fmtWindow } from "@/lib/live";
import { getActorProfile, loadActorData } from "@/lib/queries/actors";
import { latestEditionWith } from "@/lib/queries/editions";
import { getIssueDetail, listIssueSnapshots, listVmHistory } from "@/lib/queries/issues";
import { getIssueDrivers, getLiveWindow, listLiveIssueArticles } from "@/lib/queries/live";
import {
  countIssueArticles,
  getProgram,
  getProgramScoreSeries,
  latestProgramEdition,
  listAllPrograms,
  listProgramIssues,
  listProgramRecommendations,
  listPrograms,
} from "@/lib/queries/programs";
import { issueSeries, resolvePageRange } from "@/lib/queries/range";
import { rangeLabel } from "@/lib/range";
import { editionDayLong, editionLabel } from "@/lib/running";
import { getViralConfig } from "@/lib/settings";
import { type IsuStep, type OlrIsu, type OlrIsuKey, type OlrProgram, type OlrProgramKey } from "./types";

/**
 * /api/olr/{isu,isu/[key],program,program/[key]} payloads: the same queries, constants and audit rows as
 * app/(app)/isu/page.tsx, isu/[key]/page.tsx (+ components/issues/IssuePeriod), program/page.tsx and
 * program/[key]/page.tsx. Callers ran getApiUser(). Values the client cannot compute (labels that need the
 * running edition or a LiveWindow) are formatted here.
 */

type Params = Record<string, string | undefined>;

const ISU_STEPS: readonly IsuStep[] = ["aktor", "isu", "topik"];

// isu/page.tsx
const ISU_TREND_EDITIONS = 7;
// isu/[key]/page.tsx and components/issues/IssuePeriod.tsx
const ISU_LIVE_LIMIT = 10;
const ISU_PERIOD_ARTICLES = 20;
// program/page.tsx and program/[key]/page.tsx
const PROGRAM_TREND_EDITIONS = 7;
const PROGRAM_ARTICLE_DAYS = 7;
const PROGRAM_TREND_DAYS = 7;

function parseIsuStep(v: string | undefined): IsuStep {
  return ISU_STEPS.find((s) => s === v) ?? "aktor";
}

/** /isu: actors + profiling (?q=, audited), the issue steps (?step=) and the drawer (?item=, audited). */
export async function isuPage(user: SessionUser, params: Params, extra: { step?: string; q?: string; item?: string }): Promise<OlrIsu> {
  const page = await resolvePageRange(params);
  if (!page) return { page: null };
  const day = page.state.mode === "day" ? page.state.date : null;
  const step = parseIsuStep(extra.step);
  const canProfile = can(user, "profiling_aktor");
  const data = await loadActorData(page);

  const rawQuery = extra.q?.trim() ?? "";
  const query = parseProfileQuery(rawQuery);
  const match = canProfile && query ? matchActor(data.actors, query) : null;
  const current = match?.kind === "found" ? match.actor : null;
  const report = current ? await getActorProfile(data, current) : null;
  if (match) {
    await writeAudit({
      actorId: user.id,
      action: "actor.profile",
      targetType: "actor",
      targetId: current?.key ?? null,
      meta: { d: page.span.to, result: match.kind },
    });
  }

  const issueStep = day !== null && step !== "aktor";
  const selected = extra.item;
  const [rows, history, cfg, detail, period] = await Promise.all([
    issueStep ? listIssueSnapshots(day) : null,
    issueStep ? listVmHistory(day, ISU_TREND_EDITIONS) : null,
    issueStep ? getViralConfig() : null,
    day && isIssueKey(selected) ? getIssueDetail(day, selected) : null,
    // IsuPeriod: the "Daftar isu" step in range mode.
    day === null && step === "isu" ? issueSeries(page.span) : null,
  ]);
  if (detail && day) await auditView(user.id, `/isu/${detail.issue.key}`, { d: day, via: "drawer" });

  return {
    page: {
      state: page.state,
      span: page.span,
      coverage: page.coverage,
      rangeLabel: rangeLabel(page.state),
      step,
      canProfile,
      windowLabel: fmtWindow(data.window),
      scanned: data.scanned,
      registerDate: data.registerDate,
      actors: data.actors,
      issueKeys: [...data.issueLabel.keys()],
      kl: data.kl,
      profile: { query, rawQuery, match, report },
      rows,
      history: history ? Object.fromEntries(history) : null,
      cfg,
      clusters: day && step === "topik" ? stanceByCluster(data.statements) : null,
      period,
      detail,
    },
  } as OlrIsu;
}

/** /isu/[key]: one day's analysis, or the period view on a range. Null = notFound() on the server page. */
export async function isuKeyPage(user: SessionUser, key: string, params: Params): Promise<OlrIsuKey | null> {
  if (!isIssueKey(key)) return null;
  const page = await resolvePageRange(params);
  if (!page) return null;

  if (page.state.mode === "range") {
    const { span } = page;
    const [detail, vm, cfg, live] = await Promise.all([
      getIssueDetail(span.to, key),
      issueSeries(span),
      getViralConfig(),
      listLiveIssueArticles(key, page.window, ISU_PERIOD_ARTICLES),
    ]);
    if (!detail) return null;
    await auditView(user.id, `/isu/${key}`, { from: span.from, to: span.to });
    return {
      mode: "range",
      state: page.state,
      span,
      rangeLabel: rangeLabel(page.state),
      issue: detail.issue,
      series: vm.issues.find((i) => i.key === key) ?? null,
      cfg,
      live,
      windowLabel: fmtWindow(page.window),
    } as OlrIsuKey;
  }

  const date = page.state.date;
  const win = await getLiveWindow(date);
  const [detail, cfg, live, drivers, running] = await Promise.all([
    getIssueDetail(date, key),
    getViralConfig(),
    listLiveIssueArticles(key, win, ISU_LIVE_LIMIT),
    getIssueDrivers(key, win),
    getRunning(),
  ]);
  if (!detail) return null;
  await auditView(user.id, `/isu/${key}`, { d: date });
  return {
    mode: "day",
    date,
    dayLabel: editionDayLong(date, running),
    detail,
    cfg,
    live,
    drivers,
    windowLabel: fmtWindow(win),
  } as OlrIsuKey;
}

/** /program: day (cards + portfolio) or range (VM trend per program + curated cards). */
export async function programPage(params: Params): Promise<OlrProgram> {
  const page = await resolvePageRange(params);
  if (page?.state.mode === "range") {
    const { span } = page;
    const [all, vm, progDate, cfg] = await Promise.all([
      listAllPrograms(),
      issueSeries(span),
      latestEditionWith("program_snapshots", span.to),
      getViralConfig(),
    ]);
    const programs = progDate ? await listPrograms(progDate) : [];
    const byIssue = new Map(vm.issues.map((s) => [s.key, s]));
    return {
      mode: "range",
      state: page.state,
      span,
      rangeLabel: rangeLabel(page.state),
      keep: keepRangeParams(page.state, page.latest),
      vmDays: vm.days,
      all: all.map((p) => ({ ...p, series: (p.issueKey && byIssue.get(p.issueKey)) || null })),
      progDate,
      programs,
      cfg,
    } as OlrProgram;
  }

  const date = page?.state.date ?? null;
  const progDate = date ? await latestEditionWith("program_snapshots", date) : null;
  const [programs, issues, cfg, history, running] = await Promise.all([
    progDate ? listPrograms(progDate) : Promise.resolve([]),
    date ? listProgramIssues(date) : Promise.resolve([]),
    getViralConfig(),
    date ? listVmHistory(date, PROGRAM_TREND_EDITIONS) : Promise.resolve(undefined),
    getRunning(),
  ]);
  const hasCards = !!progDate && programs.length > 0;
  const source = progDate === date || !issues.some((p) => p.vm !== null) ? "kurasi" : "pipeline";
  const empty = !date || (!hasCards && source === "kurasi");
  const articles =
    date && !empty
      ? await countIssueArticles(
          issues.flatMap((p) => (p.issueKey ? [p.issueKey] : [])),
          { from: new Date(`${addDays(date, -PROGRAM_ARTICLE_DAYS)}T07:00:00+07:00`), to: (await getLiveWindow(date)).to },
        )
      : new Map<string, number>();
  return {
    mode: "day",
    date,
    progDate,
    progLabel: progDate ? editionLabel(progDate, running) : null,
    latestProgram: !hasCards ? await latestProgramEdition() : null,
    source,
    programs,
    issues,
    cfg,
    // Only the issues that have a card (the sparkline is per card).
    history: history ? Object.fromEntries([...history].filter(([k]) => programs.some((p) => p.issueKey === k))) : null,
    articles: Object.fromEntries(articles),
  } as OlrProgram;
}

/** /program/[key]. "none" = no editions (empty state); null = notFound(). */
export async function programKeyPage(user: SessionUser, key: string, params: Params): Promise<OlrProgramKey | "none" | null> {
  const date = (await resolvePageRange(params))?.span.to;
  if (!date) return "none";
  const [progDate, recDate] = await Promise.all([latestEditionWith("program_snapshots", date), latestEditionWith("recommendations", date)]);
  const program = await getProgram(progDate ?? date, key);
  if (!program) return null;
  await auditView(user.id, `/program/${program.key}`, { d: date });

  const win = await getLiveWindow(date);
  const [recs, trend, cfg, articles, issues, running] = await Promise.all([
    recDate ? listProgramRecommendations(recDate, program.issueKey) : Promise.resolve([]),
    getProgramScoreSeries(date, program.key, PROGRAM_TREND_DAYS),
    getViralConfig(),
    countIssueArticles(program.issueKey ? [program.issueKey] : [], {
      from: new Date(`${addDays(date, -PROGRAM_TREND_DAYS)}T07:00:00+07:00`),
      to: win.to,
    }),
    listProgramIssues(date),
    getRunning(),
  ]);
  return {
    date,
    dateLabel: editionLabel(date, running),
    progDate,
    recDate,
    program,
    recs,
    trend,
    cfg,
    articles: program.issueKey ? (articles.get(program.issueKey) ?? 0) : null,
    // Only a pipeline snapshot carries a labelled count (as the page's `linked`).
    linked: issues.find((p) => p.key === program.key && p.labelled !== null) ?? null,
  } as OlrProgramKey;
}
