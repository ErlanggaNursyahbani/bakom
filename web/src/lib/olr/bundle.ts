import "server-only";
import type { SessionUser } from "@/lib/auth";
import { can, type Capability } from "@/lib/auth/capabilities";
import { rangeQuery } from "@/lib/range";
import { overviewDay, presidenPage } from "./data";
import { etagOf } from "./http";

/**
 * One module's default payload for edition `d`, for GET /api/olr/bundle (the shell warms every module in one call).
 * Page agents: add ONE entry for your page.
 * - `apiUrl(d)` is the exact URL the page passes to useOlr for that edition (the client caches the payload under it).
 * - `build(user, d)` returns exactly what the page's GET route returns for `?d=` (same JSON), or undefined to omit it
 *   (no data / not found). It must not write audit rows: a view is audited only when the page is shown
 *   (useOlrAuditView → POST /api/olr/actions/audit-view), never because it was prefetched.
 * - `capability`: the route's getApiUser({ capability }); without it the key is simply left out.
 */
export interface OlrBundleBuilder {
  capability?: Capability;
  apiUrl: (d: string | undefined) => string;
  build: (user: SessionUser, d: string | undefined) => Promise<unknown>;
}

const dq = (d: string | undefined) => (d ? `?d=${d}` : "");

export const OLR_BUNDLE: Record<string, OlrBundleBuilder> = {
  overview: { apiUrl: (d) => `/api/olr/overview${dq(d)}`, build: async (_u, d) => ({ day: await overviewDay(d) }) },
  presiden: {
    apiUrl: (d) => `/api/olr/presiden${rangeQuery(d ? { d } : {})}`,
    build: async (_u, d) => ({ page: await presidenPage(d ? { d } : {}) }),
  },
};

export interface OlrBundleItem {
  url: string;
  etag: string;
  data: unknown;
}

/** The requested keys the user may see, built in parallel; unknown keys, failures and undefined results are left out. */
export async function buildBundle(user: SessionUser, d: string | undefined, keys: string[]): Promise<Record<string, OlrBundleItem>> {
  const wanted = [...new Set(keys)].filter((k) => Object.hasOwn(OLR_BUNDLE, k) && (!OLR_BUNDLE[k].capability || can(user, OLR_BUNDLE[k].capability!)));
  const built = await Promise.allSettled(wanted.map((k) => OLR_BUNDLE[k].build(user, d)));
  const out: Record<string, OlrBundleItem> = {};
  built.forEach((r, i) => {
    if (r.status !== "fulfilled" || r.value === undefined) return;
    out[wanted[i]] = { url: OLR_BUNDLE[wanted[i]].apiUrl(d), etag: etagOf(JSON.stringify(r.value)), data: r.value };
  });
  return out;
}
