import { invalidateOlr } from "./cache";

/**
 * What a successful mutation makes stale, per family. Production re-renders the current page after a server action
 * (revalidatePath / router.refresh()) and renders every other dynamic page fresh on the next visit; here the cached
 * payloads that show the changed data are marked stale instead (mounted pages refetch at once, the rest on their
 * next view; an unchanged payload costs a 304). Every mutation writes an audit row, so /admin/log is always included.
 */
export const OLR_STALE = {
  /** Tugaskan / status (assignOrgAction revalidates /org and /): the matrix and the overview's Tugaskan buttons. */
  org: ["/api/olr/org", "/api/olr/overview"],
  /** Briefs, jobs, daily PDFs: /laporan (list + /laporan/<id>) and the overview (DailyBriefBar, "Buka Daily Brief"). */
  laporan: ["/api/olr/laporan", "/api/olr/overview"],
  /** Create / update user. */
  users: ["/api/olr/admin/pengguna"],
  /** Viral Meter thresholds: tiers and levels on every page. */
  viral: [""],
  /** Four-eyes rule: the setting and /laporan's review rights. */
  fourEyes: ["/api/olr/admin/pengaturan", "/api/olr/laporan"],
  /** Session limits. */
  session: ["/api/olr/admin/pengaturan"],
  /** Own password / sessions (/profil). */
  profil: ["/api/olr/profil"],
  /** Audit only (verify chain, step-up). */
  audit: [],
} as const satisfies Record<string, readonly string[]>;

export type OlrStaleKind = keyof typeof OLR_STALE;

/** invalidateOlr every prefix of `kind`, plus /admin/log. */
export function invalidateAfter(kind: OlrStaleKind): void {
  for (const prefix of [...OLR_STALE[kind], "/api/olr/admin/log"]) invalidateOlr(prefix);
}
