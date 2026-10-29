/**
 * OLR pattern (branch imac/olr-test): JSON payloads of /api/olr/*. One GET per page view carries everything the
 * server page renders; the shell comes from GET /api/olr/shell (fetched once, again on a date change).
 * Type-only imports: safe to use from client code. Dates arrive as ISO strings (`Json<T>`).
 * One section per page: append yours at the end, do not rewrite others' (see README.md).
 */
import type { IssueDrivers } from "@/components/issues/model";
import type { HariIniPeriodData } from "@/components/overview/HariIniPeriodView";
import type { UnitKey } from "@/lib/org/units";
import type { ArticleRow } from "@/components/media/model";
import type { Role } from "@/lib/auth/capabilities";
import type { LiveWindow } from "@/lib/live";
import type { EditionDay } from "@/lib/queries/editions";
import type { ProvinceMapData } from "@/lib/queries/geo";
import type { LiveIssueGroup, OutletVolume } from "@/lib/queries/live";
import type { ArticleSentiment, Arahan, CriticalIssueNotes, DailyRecKind, Overview } from "@/lib/queries/overview";
import type { PresidenWatch } from "@/lib/queries/presiden";
import type { DateSpan, IssueSeriesResult, PageRange } from "@/lib/queries/range";
import type { ShellSnapshot } from "@/lib/queries/shell";
import type { DailyItem, DailyKind } from "@/lib/reports/daily";
import type { Running } from "@/lib/running";
import type { Level } from "@/lib/viral";
import type { ViralConfig } from "@/lib/viral";

/** What JSON.stringify makes of T: Date → ISO string. */
export type Json<T> = T extends Date
  ? string
  : T extends (infer U)[]
    ? Json<U>[]
    : T extends readonly (infer U)[]
      ? readonly Json<U>[]
      : T extends object
        ? { [K in keyof T]: Json<T[K]> }
        : T;

/** Any non-2xx: 400 bad input, 401 not signed in (or MFA/temporary password pending), 429 locked out. */
export interface OlrError {
  error: string;
}

/** POST /api/olr/login body. Sets the normal session cookie on success. */
export interface OlrLoginRequest {
  email: string;
  password: string;
  remember?: boolean;
}

/** POST /api/olr/login 200. `mfa` = the session still needs MFA (non-demo mode): this test UI cannot finish it. */
export interface OlrLoginResponse {
  ok: true;
  next: "done" | "mfa" | "setup-mfa";
}

/** GET /api/olr/auth-mode (public): login page copy and "already signed in" redirect. */
export interface OlrAuthMode {
  /** Demo mode: a correct password signs in without MFA. */
  demo: boolean;
  /** A full session (password + MFA) exists: /login sends the user on. */
  signedIn: boolean;
}

/** GET /api/olr/me 200 (and the `me` block of every page payload). */
export interface OlrMe {
  id: string;
  email: string;
  name: string;
  role: Role;
  /** Sistem area (/admin) visible. */
  isAdmin: boolean;
  canProfile: boolean;
  canDraft: boolean;
}

/** GET /api/olr/shell?d=|r=|from&to: what AppShell renders (sidebar, top bar, alert strip/ticker). */
export interface OlrShell {
  me: OlrMe;
  /** Edition days newest first; `complete` = every curated section loaded. */
  editions: (EditionDay & { complete: boolean })[];
  running: Json<Running> | null;
  unread: number;
  /** Status + ticker + module signals of the selected date (null when it has no edition). */
  snapshot: Json<ShellSnapshot> | null;
}

/** GET /api/olr/overview?d=YYYY-MM-DD (no d = latest edition). Command Overview, day mode. */
export interface OlrOverview {
  /** Day mode (?d=). Both null = no editions yet (render the empty state). */
  day: Json<OlrOverviewDay> | null;
  /** Range mode (?r= / ?from&to): HariIniPeriod. */
  range: Json<OlrOverviewRange> | null;
}

/** Hari Ini in range mode: HariIniPeriod's data + its province map (numbers only; headlines load on a click). */
export interface OlrOverviewRange extends HariIniPeriodData {
  map: ProvinceMapData;
}

/** GET /api/olr/overview/isu?d=&key= : the ?isu= issue drawer of Command Overview (null = not in that edition). */
export interface OlrOverviewIsu {
  detail: Json<IssueDetail> | null;
}

export interface OlrOverviewDay {
  date: string;
  /** Newest and oldest edition, for prev/next bounds. */
  latest: string;
  first: string;
  /** BLUF eyebrow, e.g. "Rabu, 28 Oktober 2026 · data s.d. 06.55". */
  dateline: string;
  /** National status: printed, else the most severe issue level. */
  status: Level | null;
  /** Issues in the red VM tier. */
  highTier: number;
  /** `overview.issues` already has Δ cleared when the previous edition is not comparable (as the page does). */
  overview: Overview;
  /** Keys of the top-5 issues by VM (Viral Meter teratas, Isu kritis, map layers), highest first. */
  topKeys: string[];
  cfg: ViralConfig;
  window: LiveWindow;
  /** Tugaskan state per edition date (assignedUnits(date)) for the arahan and Isu kritis recommendations. */
  assigned: Record<string, Record<string, UnitKey>>;
  /** The viewer's tugaskan_aksi capability (AssignButton's canAssign). */
  canAssign: boolean;
  /** Published daily PDFs of the day (DailyBriefBar). */
  reports: Partial<Record<DailyKind, DailyItem>>;
  /** Sebaran isu & sentimen per provinsi. */
  map: ProvinceMapData;
  /** Isu kritis: analysis + recommendations per top issue, and what moved each one (by issue key). */
  critical: { notes: CriticalIssueNotes; drivers: Record<string, IssueDrivers> };
  /** The collapsible Detail panels. */
  detail: {
    /** Media monitoring: outlet volume + newest articles per issue (5 issues × 2). */
    volume: OutletVolume;
    liveByIssue: LiveIssueGroup[];
    /** Peta panas Viral Meter: 7 days ending at `date`. */
    heatSpan: DateSpan;
    vmSeries: IssueSeriesResult;
    sentiment: ArticleSentiment;
    /** Analisis & rekomendasi (Daily Brief arahan_isu / usulan_agenda). */
    recommendations: { date: string | null; items: (Arahan & { kind: DailyRecKind })[] };
    /** Bukti terbaru: 8 key articles. */
    keyArticles: ArticleRow[];
  };
}

/** GET /api/olr/presiden?d=YYYY-MM-DD (also accepts r / from / to like the page). President Watch. */
export interface OlrPresiden {
  /** null = no editions yet. */
  page: Json<OlrPresidenPage> | null;
}

export interface OlrPresidenPage {
  range: PageRange;
  /** BLUF eyebrow: range label · news window. */
  dateline: string;
  /** "d MMM – d MMM yyyy" of the span. */
  spanLabel: string;
  /** Both persons; the view (?p=presiden|wapres|bandingkan) is chosen client-side. */
  data: PresidenWatch;
}

// ---- Isu & Program (/isu, /isu/[key], /program, /program/[key]) ----
// Type-only imports placed here so the section stays self-contained.
import type { ActorEntry, ActorMatch, KlEdge } from "@/components/issues/actorDb";
import type { ClusterStance } from "@/components/issues/actors";
import type { IssueRow as IsuIssueRow } from "@/components/issues/model";
import type { ProfileReport } from "@/components/issues/profile";
import type { PortfolioSource, ProgramIssue, ProgramRow, RecommendationRow } from "@/components/programs/model";
import type { DayValue } from "@/components/media/model";
import type { IssueBase, IssueDetail } from "@/lib/queries/issues";
import type { listLiveIssueArticles } from "@/lib/queries/live";
import type { IssueSeries } from "@/lib/queries/range";
import type { Coverage, RangeState } from "@/lib/range";

/** /isu ?step= (default aktor). */
export type IsuStep = "aktor" | "isu" | "topik";
type LiveIssueArticles = Awaited<ReturnType<typeof listLiveIssueArticles>>;

/** GET /api/olr/isu?d|r|from&to & step & q & item. Filters (?isu ?sikap ?urut ?level ?tier ?kind ?sort) apply client-side. */
export interface OlrIsu {
  /** null = no editions yet. */
  page: Json<OlrIsuPage> | null;
}

export interface OlrIsuPage {
  state: RangeState;
  span: DateSpan;
  coverage: Coverage;
  rangeLabel: string;
  step: IsuStep;
  canProfile: boolean;
  /** fmtWindow of the actor window ("Sebutan berita …"). */
  windowLabel: string;
  scanned: number;
  registerDate: string | null;
  actors: ActorEntry[];
  /** Issue keys the ?isu= filter accepts. */
  issueKeys: string[];
  kl: { date: string; edges: KlEdge[] } | null;
  /** ?q= profiling: resolved (and audited) on the server; match/report null without the capability. */
  profile: { query: string | null; rawQuery: string; match: ActorMatch | null; report: ProfileReport | null };
  /** Day mode, steps isu/topik: the edition's issues, VM history (by key) and config. */
  rows: IsuIssueRow[] | null;
  history: Record<string, (number | null)[]> | null;
  cfg: ViralConfig | null;
  /** Day mode, step topik. */
  clusters: ClusterStance[] | null;
  /** Range mode, step isu (IsuPeriod). */
  period: IssueSeriesResult | null;
  /** ?item= drawer (day mode). */
  detail: IssueDetail | null;
}

/** GET /api/olr/isu/<key>?d|r|from&to. 404 = notFound() on the server page. */
export type OlrIsuKey = Json<
  | {
      mode: "day";
      date: string;
      /** editionDayLong(date, running). */
      dayLabel: string;
      detail: IssueDetail;
      cfg: ViralConfig;
      live: LiveIssueArticles;
      drivers: IssueDrivers;
      windowLabel: string;
    }
  | {
      mode: "range";
      state: RangeState;
      span: DateSpan;
      rangeLabel: string;
      issue: IssueBase;
      /** null = the issue has no snapshot in the span. */
      series: IssueSeries | null;
      cfg: ViralConfig;
      live: LiveIssueArticles;
      windowLabel: string;
    }
>;

/** GET /api/olr/program?d|r|from&to (?urut= sorts client-side). */
export type OlrProgram = Json<
  | {
      mode: "day";
      /** null = no editions. */
      date: string | null;
      progDate: string | null;
      /** editionLabel(progDate, running). */
      progLabel: string | null;
      /** latestProgramEdition() when the edition has no cards (EditionEmpty link). */
      latestProgram: string | null;
      source: PortfolioSource;
      programs: ProgramRow[];
      issues: ProgramIssue[];
      cfg: ViralConfig;
      /** VM sparkline per linked issue key (cards only). */
      history: Record<string, (number | null)[]> | null;
      /** "Berita 7 hari" per issue key. */
      articles: Record<string, number>;
    }
  | {
      mode: "range";
      state: RangeState;
      span: DateSpan;
      rangeLabel: string;
      /** Range params that program links keep (lib/range rangeParams). */
      keep: Record<string, string>;
      /** Days of the span with any issue snapshot (coverage). */
      vmDays: string[];
      all: { key: string; name: string; issueKey: string | null; series: IssueSeries | null }[];
      progDate: string | null;
      programs: ProgramRow[];
      cfg: ViralConfig;
    }
>;

/** GET /api/olr/program/<key>?d|r|from&to. 404 = notFound(); { none: true } = no editions yet. */
export type OlrProgramKey = Json<{
  date: string;
  /** editionLabel(date, running). */
  dateLabel: string;
  progDate: string | null;
  recDate: string | null;
  program: ProgramRow;
  recs: RecommendationRow[];
  trend: { points: DayValue[]; label: string | null };
  cfg: ViralConfig;
  /** "Berita 7 hari"; null = program has no linked issue. */
  articles: number | null;
  linked: ProgramIssue | null;
}>;
// ---- K/L Watch (/kl, /kl/[slug]) ----

/** GET /api/olr/kl?d=|r=|from&to. Tabs, filters and drawers (?tab= ?item= ?ki= …) are client-side. */
export interface OlrKl {
  /** null = no editions yet. */
  page: Json<OlrKlPage> | null;
}

export interface OlrKlPage {
  range: import("@/lib/queries/range").PageRange;
  /** Date params every link keeps (`{ d }` in day mode, the range params otherwise). */
  keep: Record<string, string>;
  /** The day, or the range's last day. */
  date: string;
  /** Register edition (fallback) and Pejabat/Instansi sentiment edition. */
  stDate: string | null;
  sentDate: string | null;
  /** News window of the mentions panel. */
  window: LiveWindow;
  /** Top 8 mentioned officials, top 6 governors, articles scanned. */
  mentions: import("@/lib/queries/live").OfficialMention[];
  governors: import("@/lib/queries/live").OfficialMention[];
  scanned: number;
  /** editionLabel(date, running, true): header meta of the empty day state. */
  dayMeta: string;
  /** Empty day state: the latest edition with a register. */
  latestStatement: string | null;
  /** BLUF meta (empty when there are no statements). */
  curatedLine: string;
  /** Register rows (range mode: RangeStatementRow with editionDate) without url/urls/provenance/image credits
   *  (the drawer loads the full row). Empty = the empty states. */
  statements: (import("@/components/people/model").StatementRow & { editionDate?: string })[];
  officials: import("@/lib/queries/people").OfficialListRow[];
  institutions: import("@/lib/queries/people").InstitutionListRow[];
  /** null when there are no statements. */
  cfg: ViralConfig | null;
}

/**
 * GET /api/olr/kl/detail?<range>&item=|ki= : a drawer. Validates it (404 like the page) and audits the view.
 * `statement`: the full ?item= row (OlrKlPage's rows leave out sources/provenance/credits); `institution`: the ?ki= detail.
 */
export interface OlrKlDetail {
  statement: import("@/components/people/model").StatementRow | null;
  institution: import("@/lib/queries/people").InstitutionDetail | null;
}

/** GET /api/olr/kl/profile?slug=…&<range>. 404 for an unknown official. */
export interface OlrKlProfile {
  /** null = no editions yet. */
  page: Json<OlrKlProfilePage> | null;
}

export interface OlrKlProfilePage {
  date: string;
  stDate: string | null;
  /** "Profil <name> · <edition label>". */
  meta: string;
  official: import("@/lib/queries/people").OfficialDetail;
  /** Curated sentiment, or the interim-labelled pipeline fallback row. */
  sentiment: import("@/components/people/model").SentimentRow[];
  interim: boolean;
}

// ---- Media & Bukti (/media) ----

/**
 * GET /api/olr/media?<range>&cakupan=&kronologi=&bukti=&analisis= (the params that change the queries).
 * Client-only params (?lihat= ?urut= ?sent= …) and the cluster drawer (?klaster=) are not part of the request.
 */
export interface OlrMedia {
  /** null = no editions yet. */
  page: Json<OlrMediaPage> | null;
}

export interface OlrMediaTopic {
  query: import("@/components/media/topic").TopicQuery | null;
  result: import("@/lib/queries/media-topic").TopicResult | null;
  keywords: string[];
  cfg: ViralConfig;
}

export interface OlrMediaCurated {
  scopes: string[];
  scope: string;
  clusters: import("@/components/media/model").ClusterRow[];
  outlets: import("@/components/media/model").OutletRow[];
  /** Key articles of the cluster edition in `scope`. */
  articles: ArticleRow[];
}

interface OlrMediaShared {
  range: import("@/lib/queries/range").PageRange;
  clusterDate: string | null;
  outletDate: string | null;
  sentiment: import("@/components/media/model").IssueSentimentRow[];
  chronology: import("@/components/media/model").ChronologyCell[];
  social: import("@/components/media/model").SocialWatch;
  evidence: import("@/lib/queries/media-topic").Evidence;
  topic: OlrMediaTopic;
  curated: OlrMediaCurated | null;
}

export type OlrMediaPage =
  | (OlrMediaShared & {
      mode: "day";
      date: string;
      window: LiveWindow;
      /** editionLabel(date, running, true) / editionLabel(date, running). */
      dayMeta: string;
      eyebrow: string;
      /** The running edition's day (partial chronology bar), else null. */
      partialDay: string | null;
      volume: OutletVolume;
      /** Label of the busiest issue in the window. */
      topIssue: string | null;
      /** No curated sections: the latest edition that has them. */
      latestMedia: string | null;
      /** 7-day Score Narasi + volume series of `curated.scope` (null without curated sections). */
      series: {
        score: import("@/components/media/model").DayValue[];
        volume: import("@/components/media/model").DayValue[];
        scoreLabel: string | null;
        volumeLabel: string | null;
        volumeUnit: string | null;
      } | null;
    })
  | (OlrMediaShared & {
      mode: "range";
      keep: Record<string, string>;
      /** articleStats without the per-issue groups (not rendered in range mode). */
      art: Omit<import("@/lib/queries/range").ArticleStats, "issues">;
    });

// ---- Organisasi Deputi I (/org) ----

/** GET /api/olr/org?d=|r=|from&to. Filters (?unit= ?asal= ?status= ?q=) are applied client-side. */
export interface OlrOrg {
  /** null = no editions yet. */
  page: Json<OlrOrgPage> | null;
}

export interface OlrOrgPage {
  matrix: import("@/lib/queries/org").OrgMatrix;
  canStatus: boolean;
  canAssign: boolean;
}

/**
 * POST /api/olr/actions/org-assign (AssignInput, tugaskan_aksi) and /api/olr/actions/org-status (StatusInput,
 * ubah_status_aksi): the same validation, write and audit as assignOrgAction / setOrgStatusAction. 200 OrgActionResult
 * (`ok: false` carries the action's message); 401/403 without the session/capability.
 */
export type OlrOrgActionResult = import("@/lib/org/mutations").OrgActionResult;
// ---- Sistem, Profil & Knowledge Management (/admin/kesehatan, /admin/log, /admin/pengaturan, /admin/pengguna, /profil, /panduan) ----
// Payloads are the loaders' results (lib/admin/pages), as JSON; the OLR pages revive the dates and render the same views.

/** GET /api/olr/admin/kesehatan (lihat_log_audit; else 404). */
export type OlrAdminKesehatan = Json<import("@/lib/admin/pages").KesehatanData>;
/** GET /api/olr/admin/log?<the page's filters>&item= (lihat_log_audit; else 404). CSV: GET /api/olr/admin/log/export?<filters>. */
export type OlrAdminLog = Json<import("@/lib/admin/pages").LogData>;
/** GET /api/olr/admin/pengaturan (Sistem area; read-only without ubah_pengaturan; else 404). */
export type OlrAdminPengaturan = Json<import("@/lib/admin/pages").PengaturanData>;
/** GET /api/olr/admin/pengguna?item=<user id> (kelola_pengguna; else 404). Status/search filtering is client-side. */
export type OlrAdminPengguna = Json<import("@/lib/admin/pages").PenggunaData>;
/** GET /api/olr/profil (signed in; a temporary password is allowed). */
export type OlrProfil = Json<import("@/lib/admin/pages").ProfilData>;
/** GET /api/olr/panduan (signed in). */
export type OlrPanduan = Json<import("@/lib/admin/pages").PanduanData>;

/**
 * POST /api/olr/actions/admin/<create-user|update-user|verify-chain|save-viral|save-four-eyes|save-session> and
 * /api/olr/actions/profil/<change-password|restart-mfa|revoke-session|logout-all>. Body: the form's fields as a JSON
 * object of strings. 200 = the server action's result (validation errors in `error`); `redirect` = navigate there
 * (where the server action redirects). 401 not signed in, 404 no capability / unknown action, 400/413/415 bad body.
 */
export type OlrActionResult = import("@/lib/admin/form-state").ActionState &
  import("@/lib/admin/form-state").ChainState & { redirect?: string };
// ---- Laporan (/laporan, /laporan/[id], /laporan/verifikasi) ----
// Type-only imports, kept in this section so merges with other pages' sections stay clean.
type LaporanBriefRow = import("@/lib/queries/reports").BriefRow;
type LaporanBriefDetail = import("@/lib/queries/reports").BriefDetail;
type LaporanStatus = import("@/lib/reports/workflow").BriefStatus;
type LaporanCheck = import("@/lib/reports/workflow").Check;

/** GET /api/olr/laporan?d=|r=|from&to&tab=&laporan= : everything (app)/laporan/page.tsx renders. */
export interface OlrLaporan {
  userId: string;
  /** ?tab= parsed (draft | in_review | published). */
  tab: LaporanStatus;
  /** buat_draf_laporan. */
  drafter: boolean;
  counts: Record<LaporanStatus, number>;
  /** Brief inbox rows of `tab`. */
  rows: Json<LaporanBriefRow>[];
  /** The URL's day or range; null = no editions. */
  page: Json<PageRange> | null;
  fourEyes: boolean;
  /** Laporan harian, grouped by date (newest first). */
  daily: Json<import("@/lib/reports/daily").DailyDay>[];
  dailyRoles: { reviewer: boolean; withdrawer: boolean; viewer: boolean };
  /** Generate laporan: the jobs this user may open (Riwayat). */
  jobs: Json<import("@/lib/queries/report-jobs").ReportJob>[];
  /** ?laporan= when this user may see it. */
  selected: number | null;
  preview: import("@/components/reports/GeneratePreview").PreviewJob | null;
  /** Day for Generate cepat / Report Topik / Generate laporan: the selected day or the range's last day. */
  edition: string | null;
  /** Range mode only: the editions in the range (coverage strip). */
  editions: EditionDay[];
  /** Issues of `edition` with what the Generate laporan picker compares (drafters only). */
  issues: import("@/components/reports/issue-picker").PickIssue[];
}

/** GET /api/olr/laporan/<id>?bandingkan=N : (app)/laporan/[id]/page.tsx. 404 = not found / not visible. */
export interface OlrLaporanBrief {
  brief: Json<LaporanBriefDetail>;
  versions: Json<import("@/lib/queries/reports").VersionRow>[];
  approvals: Json<import("@/lib/queries/reports").ApprovalRow>[];
  /** Sections of the shown version (published version when published). */
  sections: import("@/lib/queries/reports").StoredSection[];
  /** ?bandingkan= when valid, and the diff of version compare-1 → compare. */
  compare: number | null;
  diffs: import("@/lib/reports/diff").SectionDiff[] | null;
  editable: boolean;
  checks: { approve: LaporanCheck; submit: LaporanCheck; review: LaporanCheck };
  /** canDownloadBrief: else the disabled "Unduh PDF (setelah terbit)". */
  downloadable: boolean;
}

/** GET /api/olr/laporan/verifikasi?next= : the checked download path and the brief to go back to. */
export interface OlrLaporanVerifikasi {
  next: string;
  back: string;
}

/** POST /api/olr/actions/laporan-* that replace a redirecting server action: where to go next. */
export interface OlrLaporanHref {
  href: string;
}
