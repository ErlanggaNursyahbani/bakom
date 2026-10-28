import "server-only";
import type { SessionUser } from "@/lib/auth";
import { can, type Capability } from "@/lib/auth/capabilities";
import { overviewPage, presidenPage } from "./data";
import { etagOf } from "./http";
import { isuPage, programPage } from "./isu";
import { klPage } from "./kl";
import { laporanPage } from "./laporan";
import { mediaPage } from "./media";
import { orgPage } from "./org";
import { olrApi } from "./paths";

/**
 * One module's default payload for edition `d`, for GET /api/olr/bundle (the shell warms every module in one call).
 * Page agents: add ONE entry for your page.
 * - `apiUrl(d)` is the exact URL the page passes to useOlr for that edition (the client caches the payload under it).
 * - `payload(user, searchParams)` IS the page's GET payload: its route returns it for any params, the bundle calls it
 *   with `?d=` only, so both are the same JSON by construction (bundle.test.ts checks every key). Undefined = omit. It must not write audit rows: a view is audited only when the page is shown
 *   (useOlrAuditView → POST /api/olr/actions/audit-view), never because it was prefetched.
 * - `capability`: the route's getApiUser({ capability }); without it the key is simply left out.
 */
export interface OlrBundleBuilder {
  capability?: Capability;
  apiUrl: (d: string | undefined) => string;
  payload: (user: SessionUser, sp: URLSearchParams) => Promise<unknown>;
}

/** The page URL params of edition `d` (the bundle only warms the default view: no range, no filters). */
const sp = (d: string | undefined) => new URLSearchParams(d ? { d } : {});
/** The range params (?d= ?r= ?from= ?to=) of a request, as resolvePageRange takes them. */
const range = (q: URLSearchParams) => ({ d: opt(q, "d"), r: opt(q, "r"), from: opt(q, "from"), to: opt(q, "to") });
const opt = (q: URLSearchParams, k: string) => q.get(k) ?? undefined;

/** Each module's payload function (its route returns exactly this) and its URL for `?d=`. */
export const OLR_BUNDLE: Record<string, OlrBundleBuilder> = {
  overview: { apiUrl: (d) => olrApi.overview(sp(d)), payload: (u, q) => overviewPage(u, range(q)) },
  presiden: { apiUrl: (d) => olrApi.presiden(sp(d)), payload: async (_u, q) => ({ page: await presidenPage(range(q)) }) },
  isu: { apiUrl: (d) => olrApi.isu(sp(d)), payload: (u, q) => isuPage(u, range(q), { step: opt(q, "step"), q: opt(q, "q"), item: opt(q, "item") }) },
  program: { apiUrl: (d) => olrApi.program(sp(d)), payload: (_u, q) => programPage(range(q)) },
  kl: { apiUrl: (d) => olrApi.kl(sp(d)), payload: async (_u, q) => ({ page: await klPage(range(q)) }) },
  media: {
    apiUrl: (d) => olrApi.media(sp(d)),
    payload: async (_u, q) => ({
      page: await mediaPage({ ...range(q), cakupan: opt(q, "cakupan"), kronologi: opt(q, "kronologi"), bukti: opt(q, "bukti"), analisis: opt(q, "analisis") }),
    }),
  },
  org: { apiUrl: (d) => olrApi.org(sp(d)), payload: async (u, q) => ({ page: await orgPage(u, range(q)) }) },
  laporan: { apiUrl: (d) => olrApi.laporan(sp(d)), payload: (u, q) => laporanPage(u, { ...range(q), tab: opt(q, "tab"), laporan: opt(q, "laporan") }) },
};

export interface OlrBundleItem {
  url: string;
  etag: string;
  data: unknown;
}

/** The requested keys the user may see, built in parallel; unknown keys, failures and undefined results are left out. */
export async function buildBundle(user: SessionUser, d: string | undefined, keys: string[]): Promise<Record<string, OlrBundleItem>> {
  const wanted = [...new Set(keys)].filter((k) => Object.hasOwn(OLR_BUNDLE, k) && (!OLR_BUNDLE[k].capability || can(user, OLR_BUNDLE[k].capability!)));
  const built = await Promise.allSettled(wanted.map((k) => OLR_BUNDLE[k].payload(user, sp(d))));
  const out: Record<string, OlrBundleItem> = {};
  built.forEach((r, i) => {
    if (r.status !== "fulfilled" || r.value === undefined) return;
    out[wanted[i]] = { url: OLR_BUNDLE[wanted[i]].apiUrl(d), etag: etagOf(JSON.stringify(r.value)), data: r.value };
  });
  return out;
}
