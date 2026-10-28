/**
 * OLR pattern (branch imac/olr-test): JSON payloads of /api/olr/*. One GET per page view carries everything the
 * server page renders; the shell comes from GET /api/olr/shell (fetched once, again on a date change).
 * Type-only imports: safe to use from client code. Dates arrive as ISO strings (`Json<T>`).
 * One section per page: append yours at the end, do not rewrite others' (see README.md).
 */
import type { IssueDrivers } from "@/components/issues/model";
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
  /** null = no editions yet (render the empty state). */
  day: Json<OlrOverviewDay> | null;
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
  /** Issues of `edition` (drafters only). */
  issues: { key: string; name: string; vm: number | null }[];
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
