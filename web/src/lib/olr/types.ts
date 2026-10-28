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
