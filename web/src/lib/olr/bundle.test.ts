import { describe, expect, it, vi } from "vitest";

vi.mock("./data", () => ({
  overviewDay: vi.fn(async (d?: string) => ({ date: d ?? "latest" })),
  presidenPage: vi.fn(async () => {
    throw new Error("db down");
  }),
}));

import type { SessionUser } from "@/lib/auth";
import { buildBundle, OLR_BUNDLE } from "./bundle";

const user = { id: "u", role: "admin" } as unknown as SessionUser;

describe("buildBundle", () => {
  it("returns url/etag/data per known key and omits unknown and failing ones", async () => {
    const out = await buildBundle(user, "2026-10-27", ["overview", "presiden", "kl", "overview"]);
    expect(Object.keys(out)).toEqual(["overview"]);
    expect(out.overview).toMatchObject({ url: "/api/olr/overview?d=2026-10-27", data: { day: { date: "2026-10-27" } } });
    expect(out.overview.etag).toMatch(/^W\//);
  });

  it("apiUrl matches the client registry for presiden", () => {
    expect(OLR_BUNDLE.presiden.apiUrl("2026-10-27")).toBe("/api/olr/presiden?d=2026-10-27");
    expect(OLR_BUNDLE.presiden.apiUrl(undefined)).toBe("/api/olr/presiden");
  });
});
