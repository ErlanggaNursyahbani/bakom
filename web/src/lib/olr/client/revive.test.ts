import { describe, expect, it } from "vitest";
import { peek, seedOlr, _resetForTests } from "./cache";
import { revive } from "./revive";

describe("revive", () => {
  it("turns JSON Dates back into Dates, deeply, and leaves other strings and Dates alone", () => {
    const at = new Date("2026-10-25T03:04:05.678Z");
    const out = revive<{ a: { publishedAt: Date | null }[]; d: string; w: { from: Date }; keep: Date }>(
      JSON.parse(JSON.stringify({ a: [{ publishedAt: at }, { publishedAt: null }], d: "2026-10-25", w: { from: at } })),
    );
    expect(out.a[0].publishedAt).toBeInstanceOf(Date);
    expect(out.a[0].publishedAt?.toISOString()).toBe(at.toISOString());
    expect(out.a[1].publishedAt).toBeNull();
    expect(out.d).toBe("2026-10-25");
    expect(revive<{ keep: Date }>({ keep: at }).keep).toBe(at);
  });

  // /media crashed (error boundary) on EvidenceWall/SocialWatch's `publishedAt?.toISOString()` with JSON strings.
  it("the cache hands pages revived payloads (bundle-seeded too)", () => {
    _resetForTests();
    seedOlr("/api/olr/media?d=2026-10-25", JSON.parse(JSON.stringify({ page: { evidence: [{ publishedAt: new Date(0) }] } })), 'W/"x"');
    const data = peek("/api/olr/media?d=2026-10-25")!.data as { page: { evidence: { publishedAt: Date }[] } };
    expect(data.page.evidence[0].publishedAt.toISOString()).toBe("1970-01-01T00:00:00.000Z");
  });
});
