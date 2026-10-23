import "server-only";
import { sql } from "@/lib/db";
import type { Level } from "@/lib/viral";
import type { SessionUser } from "@/lib/auth/session";
import { can } from "@/lib/auth/capabilities";
import type { BriefKind, BriefStatus } from "@/lib/reports/workflow";
import { TOP_ISSUES, type BriefSection, type EditionDraftData } from "@/lib/reports/template";
import type { ArahanItem, PeriodDraftData } from "@/lib/reports/period";
import { latestEditionWith } from "./editions";
import { rankOfficialMentions } from "./live";
import { articleStats, editionsIn, issueSeries, statementsIn, type PageRange } from "./range";

export interface BriefRow {
  id: string;
  kind: BriefKind;
  title: string;
  editionDate: string | null;
  status: BriefStatus;
  currentVersion: number;
  updatedAt: Date;
  lastEditorName: string | null;
  /** Version authors + submitter: the people 4-eyes keeps from approving. */
  contributorIds: string[];
  submittedByName: string | null;
  submittedAt: Date | null;
  publishedAt: Date | null;
  /** Period briefs keep their span here (see readPeriod in lib/reports/period.ts). */
  provenance: unknown;
}

type Viewer = Pick<SessionUser, "id" | "role">;

/** SQL twin of `canView` (lib/reports/workflow.ts) for lists: drafts only for ajukan_laporan tiers and participants. */
function visibleTo(u: Viewer) {
  return sql`(b.status <> 'draft' or ${can(u, "ajukan_laporan")} or b.created_by = ${u.id}
    or exists (select 1 from brief_versions x where x.brief_id = b.id and x.author_id = ${u.id})
    or exists (select 1 from brief_approvals x where x.brief_id = b.id and x.actor_id = ${u.id}))`;
}

/** Inbox rows for one status tab that `viewer` may see, most recently changed first. */
export function listBriefs(status: BriefStatus, viewer: Viewer): Promise<BriefRow[]> {
  return sql<BriefRow[]>`
    select b.id, b.kind, b.title, b.edition_date, b.status, b.current_version, b.updated_at,
           ue.name as last_editor_name, array_remove(array(select distinct author_id from brief_versions where brief_id = b.id) || b.submitted_by, null) as contributor_ids,
           us.name as submitted_by_name, b.submitted_at, b.published_at, b.provenance
    from briefs b
    left join brief_versions v on v.brief_id = b.id and v.version = b.current_version
    left join users ue on ue.id = v.author_id
    left join users us on us.id = b.submitted_by
    where b.status = ${status} and ${visibleTo(viewer)}
    order by b.updated_at desc
    limit 200`;
}

export async function countBriefs(viewer: Viewer): Promise<Record<BriefStatus, number>> {
  const rows = await sql<{ status: BriefStatus; n: number }[]>`
    select status, count(*)::int as n from briefs b where ${visibleTo(viewer)} group by status`;
  const out: Record<BriefStatus, number> = { draft: 0, in_review: 0, published: 0 };
  for (const r of rows) out[r.status] = r.n;
  return out;
}

export interface BriefDetail extends BriefRow {
  classification: string | null;
  asOf: Date | null;
  editionAsOf: Date | null;
  publishedVersion: number | null;
  approvedByName: string | null;
  approvedAt: Date | null;
  createdByName: string | null;
  /** Creator, authors and workflow actors (see `canView`). */
  participantIds: string[];
}

/** One brief, unfiltered: callers check `canView` (the PDF renderer has no session user). */
export async function getBrief(id: string): Promise<BriefDetail | null> {
  const [row] = await sql<BriefDetail[]>`
    select b.id, b.kind, b.title, b.edition_date, b.status, b.current_version, b.updated_at,
           ue.name as last_editor_name, array_remove(array(select distinct author_id from brief_versions where brief_id = b.id) || b.submitted_by, null) as contributor_ids,
           array_remove(array(select author_id from brief_versions where brief_id = b.id
                              union select actor_id from brief_approvals where brief_id = b.id
                              union select b.created_by), null) as participant_ids,
           us.name as submitted_by_name, b.submitted_at, b.published_at,
           b.classification, b.as_of, e.as_of as edition_as_of, b.published_version,
           ua.name as approved_by_name, b.approved_at, uc.name as created_by_name, b.provenance
    from briefs b
    left join brief_versions v on v.brief_id = b.id and v.version = b.current_version
    left join users ue on ue.id = v.author_id
    left join users us on us.id = b.submitted_by
    left join users ua on ua.id = b.approved_by
    left join users uc on uc.id = b.created_by
    left join editions e on e.date = b.edition_date
    where b.id = ${id}`;
  return row ?? null;
}

/** The version readers see: the published one once terbit, else the working version. */
export function shownVersion(b: Pick<BriefDetail, "status" | "publishedVersion" | "currentVersion">): number {
  return b.status === "published" ? (b.publishedVersion ?? b.currentVersion) : b.currentVersion;
}

export interface StoredSection extends BriefSection {
  source_pages?: number[];
}

export interface VersionRow {
  version: number;
  authorName: string | null;
  createdAt: Date;
  changeNote: string | null;
}

export function listVersions(briefId: string): Promise<VersionRow[]> {
  return sql<VersionRow[]>`
    select v.version, u.name as author_name, v.created_at, v.change_note
    from brief_versions v left join users u on u.id = v.author_id
    where v.brief_id = ${briefId}
    order by v.version desc`;
}

/** Section list of one version ([] when the version or its content is missing/malformed). */
export async function getVersionSections(briefId: string, version: number): Promise<StoredSection[]> {
  const [row] = await sql<{ content: { sections?: unknown } | null }[]>`
    select content from brief_versions where brief_id = ${briefId} and version = ${version}`;
  return toSections(row?.content?.sections);
}

export function toSections(v: unknown): StoredSection[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((s): s is Record<string, unknown> => !!s && typeof s === "object")
    .map((s, i) => ({
      key: typeof s.key === "string" && s.key ? s.key : `bagian-${i + 1}`,
      heading: typeof s.heading === "string" ? s.heading : "",
      body_md: typeof s.body_md === "string" ? s.body_md : "",
      ...(Array.isArray(s.source_pages) ? { source_pages: s.source_pages.filter((p) => typeof p === "number") } : {}),
    }));
}

export interface ApprovalRow {
  id: number;
  version: number;
  decision: string;
  comment: string | null;
  createdAt: Date;
  actorName: string | null;
}

export function listApprovals(briefId: string): Promise<ApprovalRow[]> {
  return sql<ApprovalRow[]>`
    select a.id, a.version, a.decision, a.comment, a.created_at, u.name as actor_name
    from brief_approvals a left join users u on u.id = a.actor_id
    where a.brief_id = ${briefId}
    order by a.created_at, a.id`;
}

/** Arahan P1 ("arahan ringkas") of one edition, in printed order. */
function arahanOf(date: string) {
  return sql<ArahanItem[]>`
    select timing, action, actors, provenance from recommendations
    where edition_date = ${date} and product = 'daily' and kind = 'arahan_ringkas'
    order by sort_order, id`;
}

/** Everything the period template needs for a resolved range (callers ran requireUser()). */
export async function getPeriodDraftData(page: Pick<PageRange, "span" | "window">): Promise<PeriodDraftData> {
  const { span } = page;
  const [editions, vm, articles, mentions, statements, statementsThrough, arahanDate] = await Promise.all([
    editionsIn(span),
    issueSeries(span),
    articleStats(page, { outlets: 5, issues: 5, perIssue: 1 }),
    rankOfficialMentions(page.window, 5),
    statementsIn(span),
    latestEditionWith("statements", span.to),
    latestEditionWith("arahan", span.to),
  ]);
  return {
    period: span,
    editions,
    window: page.window,
    issueDays: vm.days,
    issues: vm.issues,
    articles,
    mentions,
    statements,
    statementsThrough,
    arahan: arahanDate ? { editionDate: arahanDate, items: await arahanOf(arahanDate) } : null,
  };
}

/** Everything the template drafter needs for one edition, or null if the edition doesn't exist. */
export async function getEditionDraftData(date: string): Promise<EditionDraftData | null> {
  const [e] = await sql<
    {
      asOf: Date | null;
      headline: string | null;
      summary: string | null;
      coverSentence: string | null;
      statusLevel: Level | null;
      statusNote: string | null;
      findings: unknown;
    }[]
  >`select as_of, headline, summary, cover_sentence, status_level, status_note, findings from editions where date = ${date}`;
  if (!e) return null;
  const [issues, arahan] = await Promise.all([
    sql<EditionDraftData["issues"]>`
      select coalesce(i.short_name, i.name) as name, s.vm, s.level, s.kontra_pct, s.trigger
      from issue_snapshots s join issues i on i.key = s.issue_key
      where s.edition_date = ${date}
      order by s.rank nulls last, s.vm desc nulls last
      limit ${TOP_ISSUES}`,
    arahanOf(date),
  ]);
  return {
    date,
    asOf: e.asOf,
    headline: e.headline,
    summary: e.summary,
    coverSentence: e.coverSentence,
    statusLevel: e.statusLevel,
    statusNote: e.statusNote,
    findings: Array.isArray(e.findings) ? e.findings : [],
    issues,
    arahan,
  };
}
