import type { SearchRecord } from "@/components/people/url";
import type { LiveWindow } from "@/lib/live";

/** Client helpers of the OLR K/L, Media and Org pages (browser-safe). */

/** The URL's params as the server pages' searchParams record (repeated keys → arrays). */
export function spRecord(sp: URLSearchParams): SearchRecord {
  const out: SearchRecord = {};
  for (const k of new Set(sp.keys())) {
    const all = sp.getAll(k);
    out[k] = all.length > 1 ? all : all[0];
  }
  return out;
}

/** A JSON window (ISO strings) as Dates again: some panels compare times. */
export const toWindow = (w: { from: string | Date; to: string | Date }): LiveWindow => ({ from: new Date(w.from), to: new Date(w.to) });

/** `/api/olr/<path>?<range params>&<extra>` (lib/olr/paths withRange). */
export { withRange as apiPath } from "@/lib/olr/paths";
