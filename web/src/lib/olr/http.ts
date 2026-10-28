import "server-only";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { NextResponse, type NextRequest } from "next/server";

/** Per-user payloads: the browser may keep them but must ask again each time (an unchanged one costs a 304). */
export const OLR_CACHE_CONTROL = "private, max-age=0, must-revalidate";

/** Weak ETag of a JSON body (weak: the same value whether or not it is sent gzipped). */
export const etagOf = (json: string) => `W/"${createHash("sha1").update(json).digest("base64url")}"`;

/** Does an If-None-Match header list `etag` (weak comparison, "*" matches)? */
export function etagMatches(ifNoneMatch: string | null, etag: string): boolean {
  if (!ifNoneMatch) return false;
  const bare = (t: string) => t.trim().replace(/^W\//, "");
  return ifNoneMatch.split(",").some((t) => t.trim() === "*" || bare(t) === bare(etag));
}

/**
 * JSON for an /api/olr GET: ETag + Cache-Control (304 with no body when If-None-Match matches), gzipped when the
 * client accepts it (next start does not compress route handler responses; payloads reach ~300 KB).
 */
export function olrJson(req: NextRequest, body: unknown): NextResponse {
  const json = JSON.stringify(body);
  const etag = etagOf(json);
  const headers = { "cache-control": OLR_CACHE_CONTROL, etag, vary: "Accept-Encoding, Cookie" };
  if (etagMatches(req.headers.get("if-none-match"), etag)) return new NextResponse(null, { status: 304, headers });
  if (!/\bgzip\b/.test(req.headers.get("accept-encoding") ?? ""))
    return new NextResponse(json, { headers: { ...headers, "content-type": "application/json" } });
  return new NextResponse(gzipSync(json), { headers: { ...headers, "content-type": "application/json", "content-encoding": "gzip" } });
}
