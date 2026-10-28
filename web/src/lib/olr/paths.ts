import { rangeQuery } from "@/lib/range";

/**
 * The GET URL of every OLR page payload, from the page's URL params: the ONE expression shared by the page
 * (useOlr), the prefetch registry (client/prefetch.ts) and the bundle (bundle.ts), so all three hit the same cache key.
 * Browser- and server-safe (no imports beyond lib/range).
 */

type Sp = URLSearchParams;

/** `path?<range params>&<extra>` (null/undefined extras dropped; "" is kept: ?analisis= means "empty query"). */
export function withRange(path: string, sp: Sp, extra: Record<string, string | null | undefined> = {}): string {
  const q = new URLSearchParams(rangeQuery(sp));
  for (const [k, v] of Object.entries(extra)) if (v !== null && v !== undefined) q.set(k, v);
  const qs = q.toString();
  return `${path}${qs ? `?${qs}` : ""}`;
}

/** A dynamic route segment as the API path takes it: decoded once (the router may hand it encoded), then encoded. */
export function segment(raw: string): string {
  let s = raw;
  try {
    s = decodeURIComponent(raw);
  } catch {
    /* malformed escape: use as is */
  }
  return encodeURIComponent(s);
}

const pick = (sp: Sp, keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, sp.get(k)]));

/** /media params that change the server queries (the rest only filter or sort what is already loaded). */
export const MEDIA_SERVER_PARAMS = ["cakupan", "kronologi", "bukti", "analisis"] as const;

export const olrApi = {
  /** Command Overview: day (?d=) or range (?r= / ?from&to); ?isu= (drawer) and ?peta= stay client-side. */
  overview: (sp: Sp) => `/api/olr/overview${rangeQuery(sp)}`,
  /** Command Overview's ?isu= drawer for edition `date` (the payload's resolved day). */
  overviewIsu: (date: string, key: string) => `/api/olr/overview/isu?d=${encodeURIComponent(date)}&key=${encodeURIComponent(key)}`,
  presiden: (sp: Sp) => `/api/olr/presiden${rangeQuery(sp)}`,
  /** /isu: range + ?step= ?q= (profiling) ?item= (drawer); ?isu= ?sikap= ?urut= filter the loaded actors. */
  isu: (sp: Sp) => withRange("/api/olr/isu", sp, { step: sp.get("step") || null, q: sp.get("q") || null, item: sp.get("item") || null }),
  isuKey: (key: string, sp: Sp) => `/api/olr/isu/${segment(key)}${rangeQuery(sp)}`,
  program: (sp: Sp) => `/api/olr/program${rangeQuery(sp)}`,
  programKey: (key: string, sp: Sp) => `/api/olr/program/${segment(key)}${rangeQuery(sp)}`,
  kl: (sp: Sp) => withRange("/api/olr/kl", sp),
  klProfile: (slug: string, sp: Sp) => withRange("/api/olr/kl/profile", sp, { slug: decodeURIComponent(slug) }),
  media: (sp: Sp) => withRange("/api/olr/media", sp, pick(sp, MEDIA_SERVER_PARAMS)),
  org: (sp: Sp) => withRange("/api/olr/org", sp),
  /** /laporan: range + ?tab= ?laporan= (the selected Generate job). */
  laporan: (sp: Sp) => withRange("/api/olr/laporan", sp, { tab: sp.get("tab") || null, laporan: sp.get("laporan") || null }),
  adminLog: (sp: Sp) => `/api/olr/admin/log${sp.size ? `?${sp}` : ""}`,
  adminPengguna: (sp: Sp) => `/api/olr/admin/pengguna${sp.get("item") ? `?item=${encodeURIComponent(sp.get("item")!)}` : ""}`,
  adminPengaturan: () => "/api/olr/admin/pengaturan",
  adminKesehatan: () => "/api/olr/admin/kesehatan",
  profil: () => "/api/olr/profil",
  panduan: () => "/api/olr/panduan",
};
