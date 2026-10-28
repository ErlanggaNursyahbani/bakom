import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { OLR_CACHE_CONTROL, etagMatches, olrJson } from "./http";

const req = (h: Record<string, string> = {}) => new NextRequest("http://x/api/olr/a", { headers: h });

describe("olrJson ETag", () => {
  it("sends ETag + Cache-Control and a 304 with no body on a match", async () => {
    const first = olrJson(req(), { a: 1 });
    const etag = first.headers.get("etag")!;
    expect(etag).toMatch(/^W\/"/);
    expect(first.headers.get("cache-control")).toBe(OLR_CACHE_CONTROL);
    const again = olrJson(req({ "if-none-match": etag, "accept-encoding": "gzip" }), { a: 1 });
    expect(again.status).toBe(304);
    expect(await again.text()).toBe("");
    expect(olrJson(req({ "if-none-match": etag }), { a: 2 }).status).toBe(200);
  });

  it("compares weakly and accepts lists and *", () => {
    expect(etagMatches('"a", W/"b"', 'W/"b"')).toBe(true);
    expect(etagMatches('"b"', 'W/"b"')).toBe(true);
    expect(etagMatches("*", 'W/"b"')).toBe(true);
    expect(etagMatches(null, 'W/"b"')).toBe(false);
  });
});
