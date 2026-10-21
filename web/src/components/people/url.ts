/** URL-state helpers shared by Tokoh, Media and Program pages (pure; safe on client and server). */

export type SearchRecord = Record<string, string | string[] | undefined>;

/**
 * `path?…` keeping every current param except the ones in `patch`.
 * A patch value of null/undefined/"" removes that param. Param order is stable (sorted) so links are cacheable.
 */
export function withParams(path: string, current: SearchRecord, patch: Record<string, string | null | undefined> = {}): string {
  const out = new URLSearchParams();
  const keys = new Set([...Object.keys(current), ...Object.keys(patch)]);
  for (const key of [...keys].sort()) {
    const value = key in patch ? patch[key] : current[key];
    if (value === null || value === undefined || value === "") continue;
    if (Array.isArray(value)) value.forEach((v) => out.append(key, v));
    else out.set(key, value);
  }
  const qs = out.toString();
  return qs ? `${path}?${qs}` : path;
}

/** Only the edition param: `path?d=…` (for links into another menu). */
export function editionHref(path: string, date: string | null): string {
  return date ? `${path}?d=${date}` : path;
}
