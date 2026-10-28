import { describe, expect, it } from "vitest";
import { olrPrefetchFor } from "./prefetch";

describe("olrPrefetchFor", () => {
  it("maps page hrefs to the URL the page passes to useOlr", () => {
    expect(olrPrefetchFor("/")).toBe("/api/olr/overview");
    expect(olrPrefetchFor("/?d=2026-10-27&r=7d")).toBe("/api/olr/overview?d=2026-10-27");
    expect(olrPrefetchFor("/presiden?d=2026-10-27&p=wapres")).toBe("/api/olr/presiden?d=2026-10-27");
    expect(olrPrefetchFor("/presiden/?r=7d")).toBe("/api/olr/presiden?r=7d");
  });

  it("returns null for unregistered or external hrefs", () => {
    expect(olrPrefetchFor("/kl")).toBeNull();
    expect(olrPrefetchFor("https://example.com/presiden")).toBeNull();
    expect(olrPrefetchFor("/toString")).toBeNull();
  });
});
