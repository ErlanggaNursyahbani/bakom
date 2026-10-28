import { describe, expect, it, vi } from "vitest";

vi.mock("./data", () => ({
  overviewPage: vi.fn(async (_u: unknown, p: { d?: string }) => ({ day: { date: p.d ?? "latest" }, range: null })),
  presidenPage: vi.fn(async () => {
    throw new Error("db down");
  }),
}));

vi.mock("./isu", () => ({ isuPage: vi.fn(async () => ({ page: null })), programPage: vi.fn(async () => ({ mode: "day" })) }));
vi.mock("./kl", () => ({ klPage: vi.fn(async () => null) }));
vi.mock("./laporan", () => ({ laporanPage: vi.fn(async () => ({ tab: "semua" })) }));
vi.mock("./media", () => ({ mediaPage: vi.fn(async () => null) }));
vi.mock("./org", () => ({ orgPage: vi.fn(async () => null) }));

import type { SessionUser } from "@/lib/auth";
import { buildBundle, OLR_BUNDLE } from "./bundle";

const user = { id: "u", role: "admin" } as unknown as SessionUser;

describe("buildBundle", () => {
  it("returns url/etag/data per known key and omits unknown and failing ones", async () => {
    const out = await buildBundle(user, "2026-10-27", ["overview", "presiden", "nope", "kl", "overview"]);
    expect(Object.keys(out)).toEqual(["overview", "kl"]);
    expect(out.kl).toMatchObject({ url: "/api/olr/kl?d=2026-10-27", data: { page: null } });
    expect(out.overview).toMatchObject({ url: "/api/olr/overview?d=2026-10-27", data: { day: { date: "2026-10-27" } } });
    expect(out.overview.etag).toMatch(/^W\//);
  });

  it("apiUrl matches the client registry for every module", async () => {
    const { olrPrefetchFor } = await import("./client/prefetch");
    const page: Record<string, string> = { overview: "/", presiden: "/presiden" };
    for (const [k, b] of Object.entries(OLR_BUNDLE)) {
      const path = page[k] ?? `/${k}`;
      expect(b.apiUrl("2026-10-27")).toBe(olrPrefetchFor(`${path}?d=2026-10-27`));
      expect(b.apiUrl(undefined)).toBe(olrPrefetchFor(path));
    }
  });

  it("apiUrl matches the client registry for presiden", () => {
    expect(OLR_BUNDLE.presiden.apiUrl("2026-10-27")).toBe("/api/olr/presiden?d=2026-10-27");
    expect(OLR_BUNDLE.presiden.apiUrl(undefined)).toBe("/api/olr/presiden");
  });
});
