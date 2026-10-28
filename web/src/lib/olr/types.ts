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
